# Techne (`τέχνη`) — Master Execution Roadmap (Phases & Bricks)

> **Status Legend:** 🔴 Not Started · 🟡 In Progress · 🟢 Completed & Verified · ⏸️ Queued / Post-Core Sprint  
> **Cold-Start Handoff Rule:** Before executing any Brick, read [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) + the latest [`CHANGELOG.md`](CHANGELOG.md) entry, implement ONLY the next 🔴 Brick + its Four-Token Verification Gate, update its status to 🟢, append to [`CHANGELOG.md`](CHANGELOG.md), and commit/push cleanly.
>
> **Sprint Note (Dec 12, 2026):** `Brick 00B` (repo naming & AMRD manual lock) and `Brick 01` (verified YouTube index for all 34 practicals) execute immediately, followed by `Phase 1` headless physics core. Keep `I:\Career\notes\` untouched.

---

## Phase 0: Practicals Audit, Verified Video Index & Repo Bootstrap

### [x] Brick 00: Project Bible, Roadmap, Changelog & Local Standalone Repo Scaffold 🟢
* **Target Files:** `PROJECT_CONTEXT.md`, `ROADMAP.md`, `CHANGELOG.md`, `.gitignore`, `LICENSE`, `reference_assets/` (gitignored)
* **Scope:**
  * Document verified hardware specs (`Physitech PHY 8240D`), all 11 BEEE + 11 AP + 10 AMRD syllabus practicals, and the 5-bench solver-first architecture.
  * Run blind `pro` architecture critique (`operating-rules` §4) and resolve architectural risks before writing runtime code.
  * Initialize standalone local `git` repository (`main` branch).
* **Verification Gate:** All 3 planning docs present, `reference_assets/` ignored by `git status`, zero secrets tracked, blind critic objections logged and resolved.

### [x] Brick 00B: Confirm AMRD Manual Index & Create Public GitHub Repo (`Nomad1331/techne`) 🟢
* **Completed:**
  1. Captured `reference_assets/amrd_manual_index.jpg` and reconciled all `9` manual experiments (`AMRD-01..09`) + `3` syllabus extensions (`AMRD-10..12`).
  2. Renamed project folder to `I:\Career\techne`, selected Greek name **Techne** (*τέχνη*), and created public GitHub repository `Nomad1331/techne` with initial push.
* **Verification Gate:** `AMRD-01..09` verified against manual photo; `git remote -v` points to `Nomad1331/techne` and initial commit pushed cleanly.

### [x] Brick 01: Curated & Script-Verified YouTube Practical Video Index (`docs/LAB_VIDEOS.md`) 🟢
* **Target Files:** `docs/LAB_VIDEOS.md`, `scripts/verify_videos.mjs`, `scripts/render_videos_doc.mjs`, `data/practicals_catalog.json`
* **Scope:**
  * Sourced real engineering lab demonstration videos for all `34` practicals (`11 BEEE` + `11 AP` + `9 AMRD manual + 3 FEL104 syllabus extensions`, plus `BEEE-04` companion Norton's video = `35` URLs).
  * Built Four-Token verification script (`verify_videos.mjs --self-test` + `render_videos_doc.mjs --check`) checking live YouTube `oEmbed`, Innertube player JSON (`lengthSeconds`, `shortDescription`, non-`ERROR`), thumbnail `HEAD`, and byte-for-byte doc parity.
* **Verification Gate:** `verify_videos.mjs --self-test` (`1 PASS, 4 KNOWN-BAD-RED, 0 KNOWN-BAD-GREEN`), `render_videos_doc.mjs --check` (`DOC PARITY OK`), and `verify_videos.mjs` (`34/34` primary + `BEEE-04` secondary live verified) all exited `0`, audited by an independent Verifier (`3/3` planted false claims caught).

---

## Phase 1: Workspace Setup & Headless Electrical Physics Engine (`packages/engine`)

### [x] Brick 02: `npm workspaces` Setup, Vitest Harness, `BreadboardGraph` & `TerminalRegistry` 🟢
* **Target Files:** `package.json` (`npm workspaces`), `tsconfig.base.json`, `packages/engine/package.json`, `packages/engine/tsconfig.json`, `packages/engine/vitest.config.ts`, `packages/engine/src/circuit/types.ts`, `packages/engine/src/circuit/breadboard.ts`, `packages/engine/tests/breadboard.test.ts`
* **Interfaces Shipped:**
  * Full standard 830-tie-point breadboard topology (`A–E | F–J` 5-pin vertical terminal strips × 63 columns + top/bottom continuous or split `+/-` horizontal power rails).
  * Shared `TerminalRegistry`: binds `PHY8240D:CH1+/CH1-/CH2+/CH2-`, `DMM:COM/VOmA/10A`, and `OPTICS:PD_ANODE/PD_CATHODE` directly into `BreadboardGraph` nets.
  * `compileBreadboardNetlist(...)` + `areTopologiesEquivalent(...)` with `SHORTED_COMPONENT`, `DANGLING_PIN`, `SUPPLY_RAIL_SHORT`, `DMM_SOCKET_MODE_MISMATCH`, and empty-circuit guards.
* **Verification Gate:** `npm run typecheck` (`0` errors) and `npm test` (`6/6` tests in `tests/breadboard.test.ts` passed: shifted/mirrored Zener `PASS` + shifted column, reversed Zener polarity, shorted strip, rail short, DMM socket mismatch, invalid coordinate, and empty circuit `KNOWN-BAD-RED`).

### [x] Brick 03: DC MNA Solver + Island-Reference & Topology Guards (`mna_dc.ts`) 🟢
* **Target Files:** `packages/engine/src/circuit/linear_system.ts`, `packages/engine/src/circuit/mna_dc.ts`, `packages/engine/tests/mna_dc.test.ts`
* **Interfaces Shipped:**
  * Shared partial-pivoted `DenseMatrixSystem` (`linear_system.ts`) + `solveDC()` stamping ideal/series-$R_{int}$ DC voltage sources, DC current sources, resistors, inductors, and finite-impedance DMM probes (`10 MΩ` V, `100 Ω` `µA`, `1 Ω` `mA`, `0.05 Ω` `10A`, `1 mA` `OHMS/DIODE`).
  * Galvanic island auto-referencing (`0 V` per isolated island) + ideal voltage-loop guard (`IDEAL_VOLTAGE_LOOP`) + `PHY 8240D` Constant-Current (`CC`) foldback + `FUSE_BLOWN` trips.
* **Verification Gate:** `npm run typecheck` (`0` errors) and `npm test` (`14/14` tests across `breadboard.test.ts` & `mna_dc.test.ts`): `<1e-9` KCL & Tellegen conservation on 3-mesh Wheatstone bridge, BEEE-02 Superposition, BEEE-03/04 Thevenin & MPT peak proof, dual floating islands, `µA`/Ohmmeter readings, and `KNOWN-BAD-RED` open-wire `0 A`, dead-short `CC` foldback, `10A` DMM fuse blow, conflicting parallel sources, and conservation sabotage check.

### [x] Brick 04: Damped Newton-Raphson Nonlinear + Transient Solver (`Zener`, `Photodiode`, `BJT`, `FET`) 🟢
* **Target Files:** `packages/engine/src/circuit/solver_core.ts`, `packages/engine/src/circuit/devices.ts`, `packages/engine/src/circuit/nonlinear.ts`, `packages/engine/src/circuit/transient.ts`, `packages/engine/fixtures/spice_golden/golden_circuits.json`, `scripts/generate_golden_fixtures.py`, `packages/engine/tests/nonlinear.test.ts`
* **Interfaces Shipped:**
  * Smooth Shockley PN diode, Zener diode with internal $R_Z$ series breakdown node, Silicon PIN Photodiode with continuous spectral responsivity $R(\lambda)$ (`350–1120 nm` + `dark`), Ebers-Moll NPN BJT (exact KCL $I_B + I_C = I_E$), and Shichman-Hodges NMOS with exact inverted-$V_{DS}$ Jacobian (`devices.ts`).
  * Unified `runCircuitSolver()` (`solver_core.ts`) + `solveNonlinearDC()` (`nonlinear.ts`) with SPICE `pnjlim` / `limitZenerVoltage`, MOSFET step damping, 6-step source-stepping continuation fallback, and `solveTransient()` (`transient.ts`) Backward-Euler stepping.
  * Independent `scipy.optimize.root` reference fixtures checked in at `packages/engine/fixtures/spice_golden/golden_circuits.json`.
* **Verification Gate:** `npm run typecheck` (`0` errors) and `npm test`: matches all `7` Zener (`< 1e-4`), `7` Photodiode spectral (`< 1e-3 µA`), and `5` BJT transfer (`< 1e-4`) SciPy golden points, matches `5` analytical RC step points (`< 0.03 V` Backward-Euler tolerance at `0.1 ms` step), reproduces transient CE BJT CRO clipping without `Math.clamp`, and passes `KNOWN-BAD-RED` Superposition nonlinearity, Zener reversal, Photodiode dark-cap drop, NMOS cutoff/triode/inverted-$V_{DS}$, and invalid parameter guards.

---

## Phase 2: Tactile 3D Hardware Workbench + Live 2D Schematic Flagship (`apps/web`) 🟢 *(Complete & Live on 127.0.0.1:5173)*

### [x] Brick 05: Core Workbench Shell, Theme & Typed Three.js Bench Scene (`apps/web`) 🟢
* **Target Files:** `apps/web/package.json`, `apps/web/vite.config.ts` (including optional `--mode offline` single-file HTML bundle for lab PCs), `apps/web/src/scene/BenchViewport.tsx`, `apps/web/src/scene/SceneController.ts`
* **Design Rules:** Clean engineering-lab aesthetic (no generic cyberpunk gradients or walls of text), split layout (`3D Interactive Bench` | `Live 2D Schematic + Observation Table & Plotter`), crisp Orbit/Focus camera presets (`Bench Overview`, `Breadboard Close-up`, `Power Supply Panel`, `Optical Rail`).
* **Verification Gate:** `npm run build` clean; Playwright loads app at `1440x900` & `1024x768` with `0` console/WebGL errors and responsive non-overlapping panels.

### [x] Brick 06: Interactive **Physitech `PHY 8240D`** Dual RPS & **DMM** Instrument Twins 🟢
* **Target Files:** `apps/web/src/instruments/PhysitechPHY8240D.tsx`, `apps/web/src/instruments/DigitalMultimeter.tsx`, `apps/web/src/instruments/RotaryKnob.tsx`
* **Exact Hardware Controls (Matched to `reference_assets/physitech_phy8240d_rps.jpg`):**
  * Left & Right independent channels registered in `TerminalRegistry`, `POWER` toggle, `VOLTS / AMPS` display toggle switch, `INT / EXT` toggle, draggable rotary **`COARSE`** (`1 V`) + **`FINE`** (`0.05 V`) voltage knobs, **`CURRENT LIMIT`** knob with live `CC` foldback & **`FUSE BLOWN`** red lamp + resettable fuse cap, and `-`/`+` banana posts.
  * DMM rotary range dial (`OFF`, `V⎓`, `V~`, `µA`, `mA`, `10A`, `Ω`, `Continuity`), `COM`/`VΩmA`/`10A` socket validation, real probe placement on any `BreadboardGraph` node.
* **Verification Gate:** Playwright interacts with rotary knobs & `VOLTS/AMPS` switch -> 7-segment display & MNA solver output update live; shorting `+` to `-` lights `FUSE BLOWN` / drops `CC` voltage; `KNOWN-BAD-RED` putting DMM in `10A` across voltage source trips fuse instead of returning fake voltage.

### [x] Brick 07: 3D Breadboard Drag-Wire Interaction + Bidirectional 2D SVG Schematic Sync 🟢
* **Target Files:** `apps/web/src/benches/BreadboardBench.ts`, `apps/web/src/schematic/SchematicSync.tsx`, `apps/web/src/lab/ObservationDeck.tsx`
* **Scope:**
  * Hole snap raycasting (highlights 5-pin connected row strips & rails on hover so beginners *visually see* internal breadboard strips!), curved raised 3D Bézier jumper wires, pluggable components (`R`, `L`, `C`, `Zener`, `Photodiode`, `BJT`).
  * **Hybrid 2D Schematic Sync:** Clean declarative schematic coordinates for **Guided / Assisted** practicals + deterministic `elkjs` orthogonal auto-layout fallback for arbitrary **Freestyle** netlists, with bidirectional component highlight + node voltage labels.
  * 3 Mode Switcher (`Guided`, `Assisted Pre-Wired`, `Freestyle`) + interactive Observation Table (`Record Reading` button reads live DMM/RPS values, lets user compute/verify derived metrics & plot live I-V / load curves).
* **Verification Gate:** Building `BEEE-02` (Superposition) or `BEEE-09` (Zener) on 3D breadboard renders matching 2D schematic; pulling one jumper drops live DMM current to `0.00 mA` (`KNOWN-BAD-RED` stale curve check); Guided validator rejects miswired parallel ammeter.

### [x] Brick 08: Flagship Demo Vertical Slice — **`AP-07` Photodiode Optical Bench (Faculty Showcase)** + **`BEEE-02/03/04/09`** 🟢
* **Target Files:** `apps/web/src/benches/OpticalBench.ts`, `packages/benches/src/ap/photodiode.ts`, `packages/benches/src/beee/*.ts`
* **Scope (Exact Request From AP Faculty):**
  * Dedicated interactive 3D optical rail: light source with adjustable intensity/distance rail, **physically removable & swappable color filter lenses** (`405 nm` Violet, `470 nm` Blue, `525 nm` Green, `590 nm` Yellow, `635 nm` Red, `850 nm` IR, plus Dark cap), photodiode mount wired via `TerminalRegistry` to the **Physitech `PHY 8240D`** reverse-bias channel & `µA` DMM!
  * Ship first 4 high-ROI BEEE breadboard labs (`BEEE-02` Superposition, `BEEE-03` Thevenin, `BEEE-04` Norton & MPT, `BEEE-09` Zener Regulation) using the shared Breadboard + MNA + DMM + Observation Deck stack.
* **Verification Gate:** Swapping Blue (`470 nm`) -> Red (`635 nm`) -> Dark cap shifts live reverse photocurrent (`µA` range) and I-V curve strictly per $R(\lambda)$; turning `PHY 8240D` knob sweeps `0 -> -5 V` smoothly; Playwright e2e passes across all 5 flagship labs.

---

## Phase 3: AC Solver & Remaining BEEE Labs (`BEEE-01, 05–08, 10–11*`) 🟢

### [x] Brick 09: Complex AC Phasor MNA Solver (`RLC Resonance`, `3-Phase Star/Delta`, `Transformer`) 🟢
* **Target Files:** `packages/engine/src/circuit/ac_phasor.ts`, `packages/engine/tests/ac_phasor.test.ts`
* **Interfaces Required:**
  * Complex nodal admittance matrix $Y(\omega)\mathbf{V} = \mathbf{I}$ solving magnitude & phase angle for `R`, `L` ($j\omega L$), `C` ($1 / j\omega C$), transformer T-equivalent **including explicit shunt core-loss branch $R_c \parallel jX_m$** (so Open-Circuit `OC` test accurately predicts real core loss $W_0$ alongside `SC` copper loss $W_{sc}$!), and balanced/unbalanced 3-Phase Star & Delta loads ($V_L = \sqrt{3}V_{ph}$ vs $I_L = \sqrt{3}I_{ph}$).
* **Verification Gate:** Frequency sweep reproduces $f_r = \frac{1}{2\pi\sqrt{LC}}$ resonance peak & $Q$-factor cleanly; transformer OC/SC predicts $W_0 > 0, W_{sc} > 0$; 3-phase Star/Delta ratio checks (`1.732 ± 0.001`); `KNOWN-BAD-RED` opening one 3-phase wire breaks 3-phase current symmetry (checks all 3 phase currents $I_R, I_Y, I_B$ + neutral $I_N$, never a single-phase vacuous check).

### [x] Brick 10: `BEEE-01` Safety/Instruments Lab + `BEEE-10` BJT/FET Amplifier & Switch Bench 🟢
* **Target Files:** `packages/engine/src/circuit/resistor_codes.ts`, `packages/engine/tests/ce_amplifier.test.ts`, `packages/benches/src/beee/practicals.ts`, `apps/web/src/instruments/SignalScopeRack.tsx`, `apps/web/src/instruments/ResistorCodeLab.tsx`, `apps/web/src/scene/instruments3d.ts`
* **Scope:** Interactive EIA 4-band resistor color-code reader, multimeter `OHMS`/`DIODE` testing with de-energized safety & isolated DIP-trench placement, plus 3D `FGEN / CRO` rack unit + interactive Function Generator & Dual-Trace CRO feeding CE BJT amplifier breadboard driven by `Brick 04`'s **transient Backward-Euler NR solver** (authentic capacitor coupling + $V_{CE(sat)}$ / cutoff clipping!).
* **Verification Gate:** Overdriving input amplitude triggers authentic transient waveform clipping on virtual CRO (`|Av| = 168×` linear -> `9.55 Vpp` flat-clipped overdrive without `Math.clamp`); resistor color-band mismatch fails Guided check (`KNOWN-BAD-RED`); all 9 `BEEE-10` cables route with zero `PHY8240D` / `FGEN_CRO` / `DMM` chassis collisions.

### [x] Brick 11: `BEEE-05` Series RLC Resonance + `BEEE-06` 3-Phase Star/Delta Bench 🟢
* **Target Files:** `packages/engine/src/circuit/ac_phasor.ts`, `packages/engine/src/circuit/breadboard.ts`, `packages/engine/tests/ac_phasor.test.ts`, `packages/benches/src/beee/practicals.ts`, `apps/web/src/benches/ACPowerBench.ts`, `apps/web/src/instruments/AcRlcBenchPanel.tsx`, `apps/web/src/instruments/ThreePhaseBenchPanel.tsx`
* **Scope:** Heavy AC lab rack with Variable AC Source, physical `R/L/C` decade boxes & True-RMS Ammeter (`BEEE-05`), 415V 3-Phase Variac/RYBN breaker console & Star (`Y`) / Delta (`Δ`) lamp-inductor load rack (`BEEE-06`), cleanly isolating away DC PSU/DMM/Breadboard/Optical apparatus in 3D and React UI.
* **Verification Gate:** Tuning to $f_r = 1299\,\text{Hz}$ hits resonance phase $\approx 0^\circ$ (`498.7 mA`, `Q = 6.12 · BW = 212 Hz`) and scales through `4799 Hz`; balanced Star (`V_L/V_ph = 1.732`, `I_N = 0 A`) & Delta (`I_L/I_ph = 1.732`), Two-Wattmeter `W1 + W2 = P`, and open R-line / disconnected Star bridge wiring update all meters & lamps authentically; all AC/3P cables route with `0` collisions.

### [x] Brick 12: `BEEE-07` Single-Phase Transformer OC/SC + `BEEE-08` DC Motor/Generator & Cut-Out Bench + `BEEE-11*` Cross-Check Bench 🟢
* **Target Files:** `packages/engine/src/circuit/machines.ts`, `packages/engine/tests/machines.test.ts`, `packages/benches/src/beee/practicals.ts`, `apps/web/src/benches/MachinesBench.ts`, `apps/web/src/instruments/TransformerBenchPanel.tsx`, `apps/web/src/instruments/DcMachineBenchPanel.tsx`, `apps/web/src/instruments/CrossCheckPanel.tsx`
* **Scope:** Interactive Variac + 230/115V exposed laminated-core transformer OC/SC & loaded efficiency test (`BEEE-07`); explodable 3D DC shunt machine cut-out (detachable stator yoke revealing field poles, rotor coils, 12-segment copper commutator, stationary carbon brushes & RPM-synced rotation) with live field/armature rheostats & open-field runaway alarm (`BEEE-08`); side-by-side closed-form vs `@techne/engine` MNA bridge parity cross-checker (`BEEE-11*`).
* **Verification Gate:** OC test predicts core loss $W_0 \approx 62.2\,\text{W}$, SC test predicts copper loss $W_{sc} > 20\,\text{W}$, direct efficiency matches OC+SC prediction `< 1.2%`; lowering shunt field current raises DC motor speed while `KNOWN-BAD-RED` open-field triggers runaway `> 3500 RPM`; `BEEE-11*` analytical vs MNA matches `< 1e-6 V` & `< 1e-9 A`.

---

## Phase 4: Applied Physics Optics, Sensors & Electron Microscopy (`AP-01..06, 08..11`) ✅

### [x] Brick 13: Optics Physics Kernel + Interference & Diffraction Bench (`AP-01, 03, 04, 09, 10`) 🟢
* **Target Files:** `packages/engine/src/optics/*.ts`, `apps/web/src/benches/OpticsBench2.ts`
* **Scope:**
  * `AP-01` Wedge-Shaped Film & `AP-10` Newton's Rings: interactive sodium lamp (`5893 Å`), 45° glass plate, liquid drop pipette (`air` vs `water`/`oil`), and **turnable traveling microscope micrometer drum + vernier scale** where students align crosshairs on dark rings/fringes and read MSR + VSR themselves!
  * `AP-03` Laser Diffraction Grating ($d\sin\theta = n\lambda$), `AP-04` Optical Fibre NA (movable screen distance $L$, vernier spot diameter), `AP-09` Planck's Constant Photocell (swappable color filters + reverse stopping-potential null detector).
* **Verification Gate:** Newton's rings regression slope matches $4\lambda R$ within `0.1%`; switching air -> liquid shrinks ring diameters by $1/\sqrt{\mu}$; `KNOWN-BAD-RED` misreading MSR/VSR fails trial verification.

### [x] Brick 14: Sensors & Solid-State Bench (`AP-02` Pt100, `AP-05` Hall Effect, `AP-06` Ultrasonic Meter) 🟢
* **Target Files:** `packages/engine/src/sensors/*.ts`, `apps/web/src/benches/SensorBench.ts`
* **Scope:** Pt100 oil bath + stirrer/heater knob + Wheatstone/DMM calibration; Hall probe sliding between electromagnet pole pieces (`Gaussmeter` + `Ge p-type/n-type` polarity flip); Ultrasonic transducer aimed at draggable reflector trolley along millimeter track with live echo scope.
* **Verification Gate:** Callendar-Van Dusen curve accuracy `< 0.05 Ω`; flipping electromagnet current reverses $V_H$ sign (`KNOWN-BAD-RED` sign assertion).

### [x] Brick 15: Electron Microscopy Simulator (`AP-08` SEM & `AP-11` TEM) 🟢
* **Target Files:** `packages/engine/src/sensors/electron_microscopy.ts`, `apps/web/src/benches/ElectronScopeBench.ts`
* **Scope:** Authentic column-control instrument simulator: High-Voltage kV dial (`5–30 kV` SEM / `80–200 kV` TEM), condenser & objective lens focus knobs (procedural PSF defocus + astigmatism correction!), aperture selector, SE vs BSE detector mode, specimen stage X/Y + zoom (`100×–50,000×`), and TEM Imaging vs SAED Diffraction Ring mode toggle.
* **Verification Gate:** Defocus knob crosses crisp focus minimum cleanly; switching TEM Imaging -> SAED updates camera-length $L\lambda = R d$ rings deterministically.

---

## Phase 5: AMRD Mechanics, Friction & Robot Kinematics (`AMRD-01..12`) ✅

### [x] Brick 16: Mechanics Statics & Dynamics Kernel (`packages/engine/src/mechanics/*.ts`) 🟢
* **Target Files:** `packages/engine/src/mechanics/statics.ts`, `packages/engine/src/mechanics/beams.ts`, `packages/engine/src/mechanics/dynamics.ts`, `packages/engine/src/mechanics/kinematics.ts`, `packages/engine/src/index.ts`, `packages/engine/tests/mechanics.test.ts`
* **Scope:** Resolved parts & concurrent equilibrium (`AMRD-01`), polygon closure (`AMRD-02`), non-concurrent resultant & moments (`AMRD-03, 05, 11`), Lami & Jib crane boom/tie forces (`AMRD-04, 06`), beam support reactions (`UDL`, `UVL`, `Trapezoidal`, `Point`, `Moment`, `Roller/Hinge/Fixed`, `AMRD-07, 12`), static/kinetic dry friction hysteresis ($\tan\theta > \mu_s$, `AMRD-08`), elastic restitution $e$ (`AMRD-09`), and 2-DOF/6-DOF D-H homogeneous matrices ($T_0^n = \prod A_i$) + IK (`AMRD-10`).
* **Verification Gate:** `npm run typecheck` (`0` errors across all 3 workspaces), `npm test` (`10/10` engine files / `49/49` tests + `1/1` web file / `4/4` tests), `npm run build` (`10.23s`), plus independent `Brick 16 Pro Verifier` audit & `KNOWN-BAD-RED` regressions (`180°` orientation flip, `[0, 270]` stop clamp, half-plane Lami, empty-list equilibrium, dual-roller `Fx`, over-unity restitution $h_2 > h_1$, `< 1e-6 m` D-H IK round-trip).

### [x] Brick 17: Interactive 3D Mechanics Rigs (`AMRD-01..09`) 🟢
* **Target Files:** `packages/benches/src/types.ts`, `packages/benches/src/amrd/practicals.ts`, `packages/benches/src/index.ts`, `apps/web/src/benches/MechanicsStaticsRigs.ts`, `apps/web/src/benches/MechanicsBench.ts`, `apps/web/src/instruments/MechanicsLabPanel.tsx`, `apps/web/src/schematic/MechanicsSchematicTwin.tsx`, `apps/web/src/store/labStore.tsx`, `apps/web/src/scene/BenchViewport.tsx`, `apps/web/src/lab/ObservationDeck.tsx`, `apps/web/src/App.tsx`
* **Scope:** Circular 360° force table (`AMRD-01`), vertical polygon force board (`AMRD-02`), non-concurrent moment table (`AMRD-03`), Lami ring table (`AMRD-04`), Bell crank lever (`AMRD-05`), Jib crane boom+tie rig (`AMRD-06`), Load-cell Beam & SFD/BMD rig (`AMRD-07`), Crankable Inclined Plane (`AMRD-08`), and Restitution Drop/Impact tower (`AMRD-09`), paired with synchronized 2D FBD/polygon/SFD+BMD SVG twins and direct 3D interaction.
* **Verification Gate:** `npm run typecheck` (`exit 0`), `npm test` (`49/49` engine + `4/4` web), `npm run build` (`10.66s`), `npm run build:offline` (`3,392.52 kB`), `npm run verify:docs` (`DOC PARITY OK`), and `npm run verify:e2e` (`ok: true`, `consoleErrors: 0`, `pageErrors: 0`) verifying `AMRD-01..09` live solvers, `KNOWN-BAD-RED` guards, trial capture into `ObservationDeck`, plus independent `Brick 17 Pro Verifier` audit & PNG inspection.

### [x] Brick 18: 3D D-H Robot Arm Workspace & Code-Driven Vector Sandbox (`AMRD-10..12`) 🟢
* **Target Files:** `packages/engine/src/mechanics/expr_eval.ts`, `packages/engine/src/mechanics/statics.ts`, `packages/engine/src/mechanics/beams.ts`, `packages/engine/tests/mechanics.test.ts`, `packages/benches/src/amrd/practicals.ts`, `apps/web/src/benches/MechanicsRobotBench.ts`, `apps/web/src/instruments/RobotKinematicsPanel.tsx`, `apps/web/src/instruments/CodeMechanicsPanel.tsx`, `apps/web/src/schematic/MechanicsSchematicTwin.tsx`, `apps/web/src/store/labStore.tsx`
* **Scope:** RobAnalyzer-inspired 3D D-H articulated arm (`2R`, `3R`, `SCARA`, `Stanford`, `PUMA 6R`) with orthogonal $d_i/a_i$ links, live RGB $(X_i,Y_i,Z_i)$ triads, editable D-H table, smooth FK trajectory animation + end-effector trace, workspace-guarded IK (`AMRD-10`), and safe recursive-descent C/Math expression sandboxes verifying full resultant $(\Sigma F_x, \Sigma F_y, R, \theta_R)$ and beam $(R_A, R_B)$ parity (`AMRD-11, 12`).
* **Verification Gate:** `npm run typecheck` (`exit 0`), `npm test` (`50/50` engine + `4/4` web), `npm run build` (`9.97s`), `npm run build:offline` (`3,448.47 kB`), `npm run verify:docs` (`DOC PARITY OK`), and `npm run verify:e2e` (`ok: true`, `0.86 µm` PUMA IK convergence, out-of-reach preservation, `Deg-Bug`/`Moment-Bug`/radian/div-by-zero rejection, `0` errors), plus independent `Brick 18 Pro Verifier` audit & `Object.hasOwn` security harden.

---

## Phase 6: Open-Source Polish, Documentation, Packaging & Public Release 🟢

### [x] Brick 19: Community Experiment Schema, Export/Share & Faculty Presenter Pack 🟢
* **Target Files:** `packages/engine/src/circuit/breadboard.ts`, `packages/benches/src/types.ts`, `packages/benches/src/schema.ts`, `packages/benches/src/index.ts`, `packages/benches/tests/schema.test.ts`, `apps/web/src/lab/exportUtils.ts`, `apps/web/tests/exportUtils.test.ts`, `apps/web/src/lab/ObservationDeck.tsx`, `apps/web/src/store/labStore.tsx`, `apps/web/src/App.tsx`, `apps/web/src/styles/lab.css`, `apps/web/src/scene/SceneController.ts`, `docs/CONTRIBUTING_EXPERIMENTS.md`, `tests/e2e_showcase.mjs`, `tests/verify_offline.mjs`
* **Scope:** Declarative JSON experiment schema (`schemaVersion: "1.0"`) with round-trip exporter, terminal validation, and docs (`CONTRIBUTING_EXPERIMENTS.md`) so other colleges/students can author practicals without touching 3D engine code; downloadable CSV + `@media print` lab observation sheet; offline single-bundle (`vite-plugin-singlefile` `3,496.86 kB` verified zero external requests over `file:///`); live JSON import/export + `#preset=` share links + Faculty Presenter Mode.
* **Verification Gate:** `npm run typecheck` (`exit 0`), `npm test` (`50/50` engine + `9/9` schema round-trip & `KNOWN-BAD-RED` + `8/8` web), `npm run build` (`8.08s`), `npm run build:offline` (`3,496.86 kB`), `npm run verify:e2e` (`ok: true`, `customVout: 4.07`, CSV download & Presenter verified, `consoleErrors: 0`), `npm run verify:offline` (`externalRequests: 0`, `fileUrlLoaded: true`), plus independent `Brick 19 Pro Verifier` audit (`LOG-09`) & visual `v12_presenter_mode.png` inspection.

### [x] Brick 20: Independent Verification Sweep, CI Pipeline & Public Launch 🟢
* **Target Files:** `.github/workflows/ci.yml`, `README.md`, `docs/screenshots/*.png`, `docs/CONTRIBUTING_EXPERIMENTS.md`, `apps/web/src/styles/lab.css`, `tests/e2e_showcase.mjs`, `tests/verify_offline.mjs`
* **Scope:** GitHub Actions CI + GitHub Pages deployment workflow (`ubuntu-latest`: `npm ci`, `typecheck`, `test`, `verify:docs`, `build`, `build:offline`, Playwright Chromium preview `verify:e2e`, `verify:offline`, offline bundle artifact upload), 6 visually inspected showcase renders (`docs/screenshots/`), accurate `README.md` rewrite, and blind `verify-claims` adversarial audit.
* **Verification Gate:** Blind `verify-claims` audit caught `3/3` planted false claims and 4 subtle doc/print claims (`LOG-10`); post-fix local release sweep exited `0` (`npm run typecheck`, `npm test` `67/67`, `npm run verify:docs`, `npm run verify:videos` live + `--self-test`, `npm run build` `10.76s`, `npm run build:offline` `3,496.89 kB`, production preview `vite preview` + `npm run verify:e2e` `ok: true`, `npm run verify:offline` `externalRequests: 0`).
