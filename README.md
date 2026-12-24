# G1563: Mycelium Bellows

A single-screen 2D HTML5 Canvas puzzle game set inside subterranean fungal groves. Compress air bladders to pump oxygen pulses through hyphae-network bellows arrays, align directional valves to feed linked forge hearths, match cycling phase barriers, and avoid dormant spore dead-ends.

## Features
- **Zero-Dependency Stack**: Pure HTML5, CSS3, Vanilla JS, Canvas 2D API, and procedural Web Audio API sound synthesis.
- **Two Playable Stages**:
  - **Stage 1 — Tutorial Grove**: Master valve alignment and air-bladder compression while avoiding static dormant spore dead-ends (`Par 6` pulses).
  - **Stage 2 — Split-Lane Forge**: Dual split-lane bladders, faster hearth cooling, Red/Amber/Cyan cycling phase barriers, and cycling dormant spore blooms (`Par 10` pulses).
- **Stage Timer, Best Times & Efficiency Stats**: Live stage timer, `localStorage` best-time tracking, pulse accuracy percentage, and barrier block counters.
- **Pause, Help & Accessibility**: Pause/resume anytime, toggleable quick-controls card, touch input support, and polite `aria-live` state announcements.
- **Instant Play**: Open `index.html` directly in any modern browser—no build tools or local server required.

## Controls
- **Mouse / Touch**: Tap or click valves to flip alignment; press, hold, and release air bladders to charge and launch pulses; click HUD buttons to switch stages, pause, toggle SFX, or restart.
- **Keyboard**:
  - `A` / `D` or `←` / `→`: Select valve
  - `W` / `↑` / `Enter`: Flip selected valve
  - `Space` (or `Q`/`1` and `E`/`2` in Stage 2): Hold and release to compress and fire air bladders
  - `Tab`: Switch active bladder in Stage 2
  - `P` / `Esc`: Pause or resume
  - `H`: Toggle quick controls help overlay
  - `M`: Toggle sound effects
  - `R`: Instant restart
