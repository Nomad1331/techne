# Techne (`τέχνη`)

> **Open-source interactive 3D engineering laboratory in active build — planned around real circuit & physics solvers synchronized live to a 2D paper schematic.**

Existing virtual labs often behave like passive *"hit Go and watch a chart"* animations. **Techne** (*τέχνη* — Classical Greek for *embodied craft and practical know-how*) is built for first-year engineering students to wire 3D breadboards, turn physical coarse/fine knobs, swap optical filter lenses by wavelength, adjust mechanical rigs, and watch the synchronized 2D schematic and instrument readouts respond from real equations.

---

## Current Status (`Phase 1 Complete — Bricks 00–04`)

Shipped and tested on disk:
* [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — Architecture, hardware specs (`Physitech PHY 8240D`, DMM), and 34 target practicals (`11 BEEE`, `11 Applied Physics`, `12 AMRD`)
* [`ROADMAP.md`](ROADMAP.md) — Phase-by-phase build plan (`Bricks 00–20`) with Four-Token verification gates
* [`CHANGELOG.md`](CHANGELOG.md) — Append-only chronological progress & verification ledger
* [`data/practicals_catalog.json`](data/practicals_catalog.json) & [`docs/LAB_VIDEOS.md`](docs/LAB_VIDEOS.md) — Script-verified YouTube apparatus demonstration index covering all **34** practicals (`35` verified links including companion Norton's demo)
* [`packages/engine`](packages/engine) — Pure DOM-free TypeScript electrical kernel (`BreadboardGraph` 830-tie-point Union-Find netlist compiler, `TerminalRegistry`, Guided isomorphism checker, DC MNA solver with isolated-island referencing & `PHY 8240D` CC/fuse guards, damped Newton-Raphson nonlinear `Zener`/`Photodiode`/`BJT`/`NMOS` solver, and Backward-Euler transient solver) verified across **20/20 Vitest checks (3 suites)** against independent `scipy.optimize.root` golden fixtures.

---

## Target Architecture (`Bricks 05–20`, Planned / Under Construction)

1. **No Fake Lookup Curves:**
   - Electrical engine (**Phase 1 complete**; AC Phasor solver in **Brick 09**) solves via headless **Modified Nodal Analysis (MNA)**, **Newton-Raphson** nonlinear diode/Zener/photodiode/BJT steps, and transient stepping. Shorting a supply rail or wiring an ammeter in parallel triggers real current-limit foldback / `FUSE BLOWN` behavior.
   - Optics, quantum, sensor, and mechanics labs will evaluate exact domain equations (thin-film interference, Newton's rings, Hall voltage, Callendar-Van Dusen RTD, vector equilibrium, Denavit-Hartenberg transforms).
2. **Two-Way Live Twin (`3D Bench <-> 2D Schematic`):** Placing or pulling a wire on the 3D breadboard will update the canonical `BreadboardGraph` netlist and highlight the matching branch on the 2D schematic.
3. **Three Modes Per Experiment:**
   - **Guided:** Topology-aware wiring/setup coach (accepts any electrically valid hole layout).
   - **Assisted:** Pre-wired rig focused on turning instrument knobs, recording readings, and verifying graphs.
   - **Freestyle:** Open sandbox workbench to test, modify, or intentionally break circuits safely.
4. **Hardware-Faithful Instruments:** Modeled after real college bench gear — including the dual-channel **Physitech `PHY 8240D`** Regulated DC Power Supply (`COARSE`/`FINE` voltage dials, `CURRENT LIMIT`, `VOLTS/AMPS` switch, `FUSE BLOWN` indicator) and a finite-impedance **DMM** (`V`, `µA`, `mA`, `10A`, `Ω`, continuity).

---

## Verification Scripts (Live Now)

```bash
# Typecheck and run all Phase 1 headless physics & circuit solver tests
npm run typecheck && npm test

# Self-test the Four-Token YouTube claim verifier (PASS + 4 KNOWN-BAD-RED)
node scripts/verify_videos.mjs --self-test

# Verify every catalog URL live against YouTube oEmbed + Innertube player JSON + thumbnail HEAD
node scripts/verify_videos.mjs

# Verify docs/LAB_VIDEOS.md matches data/practicals_catalog.json byte-for-byte
node scripts/render_videos_doc.mjs --check
```

## License

[MIT](LICENSE)
