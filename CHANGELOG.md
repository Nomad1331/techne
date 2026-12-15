# Changelog — Techne (`τέχνη`)

> Append-only chronological record of every Brick, design review, verification run, and decision.  
> **Rule:** Never omit failures or invent results. Record ONLY directly observed commands, file paths, and verification tokens after each step.

---

## [1.0.6] - 2026-12-15 09:39 IST (Lab Hardware Alignment: Circular Table AMRD-01/02, Wall Board AMRD-03/04, Bell Crank & 100cm Clock-Dial Beam & Silver 50g/100g/200g Weights)
* **Shared Metallic Silver `50g / 100g / 200g` Slotted Weight Assembly (`slottedWeights3d.ts`, `MechanicsBench.ts`, `MechanicsStaticsRigs.ts`):**
  * Replaced single colored cylinder stacks across `AMRD-01`..`08` with `createSlottedWeightRig` / `updateSlottedWeightRig` decomposing loads into individual chamfered silver slotted `200g`, `100g`, and `50g` plates with dark slot channels riding on chrome hanger stems with isolated per-rig GPU disposal (`disposeSlottedRig` invoked cleanly inside `MechanicsBench3D.dispose()`).
* **Aligned `AMRD-01` & `AMRD-02` to Circular Force Table (`practicals.ts`, `MechanicsStaticsRigs.ts`, `MechanicsLabPanel.tsx`):**
  * Switched `AMRD_02_POLYGON_BOARD` to `benchType: 'mech_force_table'`, `defaultCamera: 'mech_top'` so both `AMRD-01` and `AMRD-02` use the `360°` circular dial table with unobstructed perimeter pulleys, radial/drop cords, and slotted silver weights (`POLYGON CLOSED` / live 2D Tip-to-Tail Polygon twin).
* **Unified `AMRD-03` & `AMRD-04` onto Hanging Wall Board + Perforated Plate (`practicals.ts`, `MechanicsStaticsRigs.ts`, `MechanicsSchematicTwin.tsx`, `BenchViewport.tsx`):**
  * Built shared `wallBoardGroup` (`img3` wooden frame, tracing paper backing, left/right corner pulleys + outer hanging weights, suspended rectangular perforated plate, and central weight hanging freely below the rail) for BOTH `AMRD-03` (`8` punched eyelets, exact `10 * Math.SQRT2` non-concurrent equilibrium, draggable plate loads) and `AMRD-04` (clean `3`-hole TL/TR/BC plate, Lami `150°/60°/270°` tracing rays & `α, β, γ` pill badge, grounded overhead readout struts).
* **Rebuilt `AMRD-05` Wood & Steel Bell Crank Lever (`MechanicsStaticsRigs.ts`, `BenchViewport.tsx`, `MechanicsSchematicTwin.tsx`, `MechanicsLabPanel.tsx`):**
  * Modeled `img1` replica: white laminated deck with mahogany trim & front plaque (`BELL CRANK LEVER APPARATUS`), left hardwood post + diagonal gusset, interactive black fluted star handwheel (`bell-tension-drag`), silver + yellow-collar tubular spring balance, 24-link safety chain, grounded readout post behind panel, notched `+X` hardwood lever arm with `0..40 cm` yellow scale, blue rectangular loop stirrups (`bell-load-drag`), slotted `+50g/+100g/+200g/-100g` controls, and world-transform `bcVertCollar.getWorldPosition` tracking so the pull rod and plumb silver weights stay connected across `-12°..+12°` tilt.
* **Rebuilt `AMRD-07` / `AMRD-12` Simply Supported 100cm Clock-Dial Beam (`practicals.ts`, `MechanicsBench.ts`, `MechanicsLabPanel.tsx`, `MechanicsSchematicTwin.tsx`, `BenchViewport.tsx`, `SceneController.ts`):**
  * Configured `AMRD_07_BEAM_REACTIONS` to `1.00 m` (`-50..0..+50 cm`, center `0`) notched wooden beam with steel under-spine, `4.0 N` (`~400g`) & `6.0 N` (`~600g`) black steel rectangular loop stirrups (`beam-load-drag`), and twin flared silver pedestals (`beam-support-drag`) with rotating circular clock-dial needles (`R_A = 4.6 N`, `R_B = 5.4 N`), centered front nameplate (`SIMPLY SUPPORTED BEAM APPARATUS`), and widened `mech_rig` camera margin (`[0.0, 3.15, 8.35]`).
* **Verified Clean (post-edit + Blind `pro` Hardware Fidelity Verifier `f376f528-b7cc-447d-8123-39d328ccf9ab`):**
  * `npm run typecheck` (`0` errors across `@techne/engine`, `@techne/benches`, `@techne/web`), `npm test` (`76/76` passed: `51` `@techne/engine`, `10` `@techne/benches`, `15` `@techne/web` incl. updated `amrd3d.test.ts`), `npm run build` (`7.81s`), `npm run build:offline` (`7.72s`, `3,613.68 kB`), `npm run verify:docs` (`DOC PARITY OK`), `npm run verify:e2e` (`ok: true`, `0` console/page errors), and `npm run verify:offline` (`3613683` bytes, `0` external requests, `0` console/page errors).

---

## [1.0.5] - 2026-12-14 20:39 IST (AMRD-01..12 Recursive Physics, 3D/2D Rig, Camera & Regression Overhaul)
* **Fixed `AMRD-08` Pulley-Weight Kinematics & Base Clearance (`MechanicsBench.ts`, `MechanicsSchematicTwin.tsx`, `amrd3d.test.ts`):**
  * Replaced broken `0.45x` pan drop (`panDrop = 0.72 + fricSlideS * 0.45`) and floor clamp (`Math.max(0.22, ...)`) — which caused the hanging pan and sliding block to move wrong/freeze together — with exact **1:1 inextensible rope length conservation** (`L_cord = 1.92`, `panDrop = L_cord - horizLen`) atop an elevated `oy = 1.36` hinge pedestal so the counterweight pan climbs `+Y` when the block slides `-X` down-ramp, drops `-Y` when pulled up-ramp, and clears `frBase` down to `0°` (`SLIPPING_UP`), plus scaled the `AMRD-08` 2D SVG up to `60°` without clipping the `"mg"` label.
* **Overhauled `AMRD-01..06` Statics Rigs & Camera Framing (`SceneController.ts`, `BenchViewport.tsx`, `MechanicsStaticsRigs.ts`, `statics.ts`, `practicals.ts`):**
  * Added `mech_rig` (`Rig View`) and pulled `mech_top` (`Dial View`, `[0, 6.25, 3.65]` -> `[0, 1.32, 0]`) so `AMRD-01`/`04` perimeter pulleys and masses remain uncropped; wired 3D pulley angular drag (`force-pulley-drag`) and non-concurrent collar drag (`nonconc-drag`) in `BenchViewport.tsx`.
  * Fixed `solveLamiTheorem` exterior opposite cyclic angle wrapping (`[60, 240, 60]`), Force Table tripod grounding (`y = 0.07`), `1024x1024` dial ticks, and `0.073` pin clearance (`AMRD-01`/`04`); adjusted `AMRD-02` `rBoard = 0.68` and compact cord drops (`dropLen = dir.y > 0.25 ? 0.12 : 0.24`) so Red `F5` pan bottom (`+0.137`) cleanly clears Green `F3` wheel top (`+0.070`) and Purple `F4` stays clear above the frame bottom; fixed `AMRD-03` centered bar moment (`halfL`), raised `ncScreen` (`y = 3.15`) above `ncTopBar`, and brought `H2` arrow in front (`z = 0.13`); counter-rotated `AMRD-05` hangers plumb (`rotation.z = tiltRad`) and shifted `spPillar`/`bcSpringCarriage` right for `120° + L2 = 0.40 m` clearance; raised `AMRD-06` depressed-boom `oy`/`hookWorldY` above `jibBase`.
* **Fixed `AMRD-07`, `AMRD-09`, `AMRD-10`, `AMRD-11` & `AMRD-12` (`dynamics.ts`, `MechanicsBench.ts`, `MechanicsRobotBench.ts`, `MechanicsSchematicTwin.tsx`, `labStore.tsx`, `App.tsx`, `ObservationDeck.tsx`, panels):**
  * Differentiated `AMRD-07` pin/roller beam supports, added front-visible cantilever `beamWallMomentArc` (`z = 0.355`), enabled `appliedMomentNm`, wired `AMRD-12` 3D & sign-aware 2D mismatch vectors + `recordObservation` parity check, and guarded invalid recordings (`AMRD-06/07/09`).
  * Rejected non-approaching (`u1 <= u2`) collision inputs in `solveDirectCollision`, upgraded `AMRD-09` tower to exact piecewise parabolic rebound (`h_k = h_1 * e^(2k)`) and separated `0.34` sphere track collision, and added mode-aware `ObservationDeck` axes.
  * Grounded `AMRD-10` planar `basePlinth`, excluded vertical `dM` from horizontal XY `reachRing`, centered `robotScreen` (`(0, 2.22, -1.55)`) with live `drawRobotScreen` updates during `Animate FK` sweeps, added 6-DOF RPY inputs, and upgraded `AMRD-11` `1024x720` polar plot + mismatch vector.
* **Verified Clean (post-edit + 2 Blind `pro` Verifier Rounds):**
  * `npm run typecheck` (`0` errors across `@techne/engine`, `@techne/benches`, `@techne/web`), `npm test` (`76/76` passed: `51` `@techne/engine` incl. `mechanics.test.ts` 8 tests, `10` `@techne/benches`, `15` `@techne/web` incl. new `amrd3d.test.ts` 4 tests), `npm run build` (`9.49s`), `npm run build:offline` (`9.65s`, `3,599.52 kB`), `npm run verify:docs` (`DOC PARITY OK`), `npm run verify:e2e` (`ok: true`, `0` console/page errors), and `npm run verify:offline` (`3599523` bytes, `0` external requests, `0` console/page errors).

---

## [1.0.4] - 2026-12-14 16:33 IST (RLC Decade Knobs, Grounded 3-Phase Shelf & Lamp Cage, Clockwise MECO DMM Modes & PHY 8240D AMPS/CC)
* **Fixed `BEEE-05` Series RLC Decade Box Knobs (`ACPowerBench.ts`):**
  * Replaced sideways `dial.rotation.x = -Math.PI / 2` + Euler-coupled `rotation.y` (`makeDecadeBox` / `syncRlc`) — which tilted the Capacitance knob and sank the Inductance knob into the cyan cap — with an upright coaxial `+Y` dial assembly (`dialHolder`, `collarRing`, `knobCyl`, `knobPtr`) rotating purely around `rotation.y`, plus adjusted top binding posts (`z + 0.26`, normal `(0, 1, 0.05)`).
* **Grounded `BEEE-06` 3-Phase Workbench Shelf & Structural Lamp Cage (`ACPowerBench.ts`):**
  * Repositioned and narrowed the rear blue bench shelf (`shelfW=7.4, shelfD=1.38, shelfX=0.15, shelfY=2.52, shelfZ=-1.62`) on 4 tubular steel legs, footpads, side struts, and rear brace resting on `y=0`, enclosed `benchSummaryCanvas` in `sumHousing`, and replaced the wireframe cube in `threePhaseGroup` with square structural frame bars, wooden mounting strips, and `18` ceramic E27 lamp sockets.
* **Fixed `MECO DMM 603+` Clockwise Dial Easing & Mode Accuracy (`instruments3d.ts`, `DigitalMultimeter.tsx`, `BenchViewport.tsx`, `devices.ts`, `solver_core.ts`, `labStore.tsx`):**
  * Reordered `DMM_MODE_ORDER` strictly clockwise (`['OFF', 'AC_VOLTS', 'DC_UA', 'DC_MA', 'DC_10A', 'DIODE', 'OHMS', 'DC_VOLTS']` across `0° -> 42° -> 64° -> 104° -> 124° -> 202° -> 244° -> 314° -> 360°`), synced `makeMecoDmmFaceplateTexture()` ticks (`84°:'20m'`, `104°:'200m'`, `124°:'10A'`, `146°:'200m~'`, `164°:'20m~'`) and `DigitalMultimeter.tsx` `DMM_DIAL_MODES`, and added unwrapped shortest-CW angle easing (`update(dt)` via `BenchViewport.tsx:onUpdate`).
  * Fixed `DIODE` open/reverse compliance (`> 3.2 V` -> `Number.POSITIVE_INFINITY` / `O.L V` in `solver_core.ts`) and reverse-bias NR convergence in `devices.ts` (`limitJunctionVoltage` now steps directly past `vOld <= -3.0` while preserving `limitZenerVoltage` clamping).
  * Added AC-coupled True-RMS `AC_VOLTS` calculation (`sqrt(mean((v(t) - mean)^2))` from `solvedTransient` samples, `0.000 V` on constant DC, verified `> 1.0 Vrms` on `BEEE-10` in `labStore.tsx`).
* **Upgraded `PHY 8240D` `VOLTS / AMPS` Readout & `I-LIMIT` (`PhysitechPHY8240D.tsx`, `instruments3d.ts`, `BenchViewport.tsx`):**
  * Updated `AMPS` 7-segment display precision (`amps >= 10 ? toFixed(2) : toFixed(3)`) so milliamp circuits such as `BEEE-02` (`4.2 mA`) display `0.004 A` instead of `0.00`, and lowered `I-LIMIT` (`currentLimitA`) from `0.05..1.5 A` (`50 mA` step) to `0.01..1.5 A` (`10 mA` step) with `VOLTS ▲ / AMPS ▼` display-selector clarify tooltip for Constant-Current (`CC`) mode.
* **Verified Clean (post-edit):** `npm run typecheck` (`0` errors across `@techne/engine`, `@techne/benches`, `@techne/web`), `npm test` (`72/72` Vitest tests across `engine`, `benches`, and `web`), `npm run build`, `npm run build:offline`, `npm run verify:docs`, `npm run verify:e2e`, and `npm run verify:offline`.

---

## [1.0.3] - 2026-12-14 15:15 IST (Solid Multi-Part CAD Exploded DC Machines, PBD Collision-Based Wire Physics & Upright Zener Regulator Setup)
* **True Multi-Part Solid Exploded Views (`BEEE-08` — `MachinesBench.ts`, `e2e_showcase.mjs`):**
  * Replaced zero-thickness partial cylinder sheets with extruded solid thick-walled split yokes (`makeThickArcShell` for Cobalt-Teal TEFC DC Motor, `makeThickOctagonSplit` for Emerald Octagonal DC Shunt Generator) with machined split flanges, eyebolt, solid terminal bosses, and CAD guide dowels visible during explosion.
  * Added axially sliding cast front & rear bearing end-shields (`motorFrontBell`, `motorRearBell`, `genFrontBell`, `genRearBell`) riding smoothly along elongated drive shafts (`motorShaft`, `mgShaft`) alongside detailed laminated slotted steel cores, axial copper armature bars, end-winding coils, 16-segment copper/mica commutators, cooling fans, brush holders, and 4 internal wound shunt field poles (`buildDetailedArmature`) in BOTH Motor and Generator rigs.
* **Collision-Based PBD Multi-Wire Rope Physics (`wireRouter.ts`, `WireHarness3D.ts`, `BreadboardBench.ts`, `wireRouter.test.ts`):**
  * Implemented simultaneous multi-wire Position-Based Dynamics solver `routeAllBenchWires` enforcing tabletop gravity sag, inextensible Gauss-Seidel segment lengths, flexural smoothness, rotatable OBB chassis clearance, placed `BB_COMP_*` component dome obstacles (`BreadboardBench.ts`), and 3D segment-to-segment capsule collision separation (`findWireToWireCollisions`) so crossing bench leads drape cleanly over one another without intersecting.
  * Replaced sharp 5-point jumper corner seeds with smooth cosine-arch solid-core jumper curves and added PBD multi-wire crossing + `KNOWN-BAD-RED` collision regression tests (`wireRouter.test.ts` `6/6` passed).
* **Zener Regulator 2D Schematic Orientation & Clean Breadboard Layout (`BEEE-09` — `SchematicSync.tsx`, `practicals.ts`):**
  * Fixed declarative `'V'` & `'H'` component orientation logic in `SchematicSync.tsx` relative to the ground reference net (`gndNet`) and neighbor buses so `DZ1` (`pins: [anode, cathode]`) draws upright (`rot = -90`, orange Z-bar at top `+5.12V`, anode at bottom `GND`) with zero crossed wires (and still reflects reversed polarity if plugged in backwards), plus clean non-overlapping voltage/load label spacing.
  * Separated `BEEE-09` breadboard components cleanly across upper and lower halves (`Rs` `B8->B13`, `DZ1` `D18->D13`, amber DIP trench bridge `E13->F13`, `RL` `G13->G18` with ground jumpers `E18->BOT-:17` / `J18->BOT-:21` and front-side probes `I13->DMM:VOmA` / `DMM:COM->BOT-:24`), and refreshed showcase PNGs ([`beee08_dc_machine.png`](file:///I:/Career/techne/docs/screenshots/beee08_dc_machine.png), [`ap07_photodiode.png`](file:///I:/Career/techne/docs/screenshots/ap07_photodiode.png), [`beee01_breadboard.png`](file:///I:/Career/techne/docs/screenshots/beee01_breadboard.png)).
* **Verified Clean (post-edit):** `npm run typecheck` (`0` errors across `@techne/engine`, `@techne/benches`, `@techne/web`), `npm test` (`70/70` Vitest tests: `50` engine, `10` benches, `10` web), `npm run build` (`8.77s`), `npm run build:offline` (`8.90s`, `3,560.54 kB`), `npm run verify:docs`, `npm run verify:e2e` (`ok: true`, `0` console/page errors, incl. exploded motor/generator captures), and `npm run verify:offline` (`3560538` bytes, `0` external requests, `0` console/page errors).

---

## [1.0.2] - 2026-12-14 12:24 IST (RPS & DMM Hardware Fidelity, Smooth Draped Wiring, 3-Phase Load Bank, Distinct DC Motor/Generator & 5-Hole Breadboard Leads)
* **PHY 8240D Dual RPS & Shared HV Unlock (`instruments3d.ts`, `PhysitechPHY8240D.tsx`, `BenchViewport.tsx`, `labStore.tsx`):**
  * Replaced flat panel geometry with brushed aluminum faceplate, cream louvered vents, beveled neon-green 7-segment LEDs (`digitW=35` so `220.0` clears `CC`), `INT/EXT` chrome toggles, `100 V` input sockets, master `MAINS` toggle powering CH1 & CH2 together, and shared `psuHvUnlocked` state synced across HUD sliders and 3D knob drags (`0–30 V` spec or `0–250 V` HV unlock).
* **MECO DMM 603+ Bench Multimeter (`instruments3d.ts`, `DigitalMultimeter.tsx`):**
  * Built yellow rubber-holstered tilted (`0.22 rad`) **MECO DMM 603+** with evenly spaced radial dial legends (`V~`, `A=`, `A~`, `hFE`, `Diode`, `Ω`, `V=`), `HOLD`/`LIGHT` labels, `NPN/PNP E C B E` socket, `20A MAX | COM | VOmA` bottom jacks, working 3D `dmm-backlight` sync, and proper `O.L` + auto-scaled `kΩ`/`MΩ` LCD formatting.
* **Physics-Draped Wiring & Rotated OBB Routing (`wireRouter.ts`, `WireHarness3D.ts`, `wireRouter.test.ts`):**
  * Replaced out-of-order Catmull-Rom midpoint insertion with monotone piecewise `findNearestSegmentIndex` floor-guarded splines (`tension = 0.28`), tangent exit boots, front-tabletop / rear-gutter avoidance, rotated `localBox`/`invMatrix` OBB checks for the tilted DMM and instruments, pose-aware `WireHarness3D.sync()` keys, and full GPU resource disposal (`dispose()`).
* **Cresta 3-Phase Variac & `ME LOAD BANK` (`BEEE-06` — `ACPowerBench.ts`, `ThreePhaseBenchPanel.tsx`):**
  * Added tall cream Cresta 3-phase auto-transformer Variac (star handwheel, R/Y/B/N MCBs + posts), perforated `ME LOAD BANK` cabinet with 6 live moving-iron panel meters, `3×6` yellow/red rotary cam switches, star/delta selector, adjacent filament bulb wire cage (dark `< 0.05 A` when open), rear blue benchtop meter shelf with clickable `LINE`/`PHASE` probe mode, and synced neutral toggle (`openLines.N`).
* **Distinct DC Shunt Motor vs Coupled Prime-Mover Generator (`BEEE-08` — `MachinesBench.ts`, `DcMachineBenchPanel.tsx`):**
  * Separated `dcMotorAssembly` (TEFC teal frame, Prony brake drum, spring balance gantry, 3-point starter, interactive torque slider) from `dcGeneratorAssembly` (dual-unit slate prime mover, yellow coupling guard, octagonal emerald generator, restored continuous rotating shaft/armature/commutator, bolted 6-post Bakelite cutout hood, 4-bulb load box).
* **5-Hole Breadboard Spans, Formed Leads & Placement Guards (`practicals.ts`, `BreadboardBench.ts`, `ComponentFab.tsx`, `schema.test.ts`, `CrossCheckPanel.tsx`):**
  * Refactored all built-in BEEE presets (`BEEE-01/02/03/04/09/10/11*` + `FREESTYLE`) to `<= 5`-column same-half matrix pins with separate jumper wires, formed 90° lead knuckles & 3-pin closed-back TO-92 packages, added GPU mesh cleanup in `BreadboardBench`, enforced uniform same-half & `<= 6`-column matrix placement + `NaN` draft sanitization, added `schema.test.ts` structural span tests, updated `CrossCheckPanel.tsx` strip-aware pin lookup, and refreshed showcase PNGs (`ap07_photodiode.png`, `beee01_breadboard.png`, `beee08_dc_machine.png`).
* **Verified Clean (post-edit):** `npm run typecheck` (`0` errors across all 3 workspaces), `npm test` (`69/69` Vitest tests: `50` engine, `10` benches, `9` web), `npm run build` (`10.22s`), `npm run build:offline` (`9.77s`, `3,548.82 kB`), `npm run verify:docs` (`DOC PARITY OK`), `npm run verify:e2e` (`ok: true`, `0` console/page errors), and `npm run verify:offline` (`3548818` bytes, `0` external requests, `0` console/page errors).

---

## [1.0.1] - 2026-12-14 01:57 IST (College Lab Apparatus Fidelity, Constant-Angle Diffraction & Observation Sheet Polish)
* **Hardware Fidelity (`AP-01` & `AP-10` — Slotted Wooden Sodium Lamp & L-Arm Traveling Microscope):**
  * Replaced the flat gray lamp box with an authentic **hinged wooden slotted sodium vapor lamp** (`589.3 nm` glowing vertical front slit, butterfly door hinges, right clasp latch, top power cord grommet & mounting studs) projecting an amber wedge onto the `45°` beam-splitter.
  * Upgraded the traveling microscope (`OpticsBench2.ts`) to match the college **L-arm `0.02 mm` Vernier model**: heavy black cast-iron leveling bed, `0–18 cm` brushed steel horizontal scale with twin guide rails and right micrometer knob, sliding chrome `0..10` Vernier index with circular reading loupe, rear L-arm carriage leg anchoring the golden-yellow vertical column (`1–13 cm` scale, `VERNIER READING 0.02 mm` nameplate, top wheel), and unobstructed vertical eyepiece tube.
  * Synced `@techne/engine` (`interference.ts`), `practicals.ts`, and `OpticsMicroscopePanel.tsx` to **`1 MSD = 1.0 mm`, `50` Vernier divisions, `LC = 0.02 mm`** with a 50-division SVG caliper scale, IEEE-754 epsilon tolerance (`±0.04 mm` exact boundary), `NaN`/clamp guards, and empty-input rejection.
* **Constant-Angle Laser Diffraction & Printed Screen Strip (`AP-03`):**
  * Fixed both 3D rays (`OpticsBench2.ts`) and `2D CIRCUIT TWIN` (`SchematicSync.tsx`) so diffraction angles $\theta_m = \arcsin(m\lambda / d)$ remain invariant when increasing `screenDistanceCm`; outer wide-angle rays (`300`/`600 l/mm`) sail past and behind the `±22 cm` screen without bending inward, show `'Missed'` in the table, and map un-mirrored spots onto the `2.992`-wide screen canvas.
  * Replaced the XY line chart in `ObservationDeck.tsx` with `<DiffractionScreenRecordStrip />` showing recorded trial strips, prominent bright `m = 0 CENTRAL` glow, and exact `solveDiffractionGrating` positions per row.
* **`1 mm / 1 cm` Graph Paper Trace Sheet (`AP-04` — Optical Fibre NA):**
  * Replaced dark rings & line plot with green-on-ivory **`1 mm` minor / `1 cm` major millimeter graph paper** on both the 3D target screen (clamped cone radius above tabletop) and 2D `<FibreGraphPaperSheet />` (`ObservationDeck.tsx`) showing live diameter `W` (`mm`) and dashed traced trial circles, plus constant-acceptance-angle scaling in `SchematicSync.tsx`.
* **Photodiode Rig Spacing & Disposal Hygiene (`AP-07`):**
  * Separated `PHY 8240D` (`x = -4.65`), centered `OpticalBench` (`RAIL_ORIGIN.x = 0.8`), and `DMM` (`x = +5.15`) in `instruments3d.ts` & `OpticalBench.ts` with verified non-intersecting `Box3` geometry (`wireRouter.test.ts`), updated `CAMERA_PRESETS.optics`, fixed `lampSwitch` parenting & `dispose()` traversal, and refreshed [`docs/screenshots/ap07_photodiode.png`](docs/screenshots/ap07_photodiode.png).
* **Verified Clean (post-edit):** `npm run typecheck` (`0` errors across all 3 workspaces), `npm test` (`67/67` Vitest tests: 50 engine, 9 benches, 8 web), `npm run build` (`6.92s`), `npm run build:offline` (`6.93s`, `3,510.86 kB`), `npm run verify:docs`, `npm run verify:e2e` (`ok: true`, `0` console/page errors), and `npm run verify:offline` (`3510861` bytes, `0` external requests, `0` console/page errors).

---

## [1.0.0] - 2026-12-13 17:59 IST (Brick 20 & Phase 6 Complete — CI Pipeline, Verified Showcase README, Claims Audit & Public Launch)
- **GitHub Actions CI & Pages Deployment (`.github/workflows/ci.yml`, `tests/e2e_showcase.mjs`, `tests/verify_offline.mjs`):**
  - Added full CI workflow running `npm ci`, `npm run typecheck`, `npm test`, `npm run verify:docs`, `npm run build`, `npm run build:offline`, Playwright Chromium preview verification (`vite preview` on `127.0.0.1:4173`), `npm run verify:offline`, offline HTML artifact upload, and `main` branch GitHub Pages deployment.
  - Added Linux `--no-sandbox` WebGL launch flag in Playwright runners for `ubuntu-latest` compatibility.
- **Showcase Renders & Grounded Documentation (`README.md`, `docs/screenshots/*.png`, `docs/CONTRIBUTING_EXPERIMENTS.md`, `apps/web/src/styles/lab.css`):**
  - Captured and visually inspected 6 showcase renders (`ap07_photodiode.png`, `beee01_breadboard.png`, `beee08_dc_machine.png`, `ap09_planck_photocell.png`, `ap11_tem_saed.png`, `amrd10_robot_dh.png`) embedded cleanly into a factual overhaul of [`README.md`](file:///I:/Career/techne/README.md).
- **Independent Blind `verify-claims` Audit (`881f420f-383e-4d5c-b90b-ca7547767af8`, logged as `[2026-12-13 · LOG-10]` in `I:\Career\IMPROVS.md`):**
  - Checker caught `3/3` planted false claims (`C-09` test count, `C-10` Workbox/`/techne/` base, `C-11` `BEEE-08` filter cap misattribution), verified `8/8` true claims with zero false positives, and surfaced 4 doc/CSS drifts that were fixed immediately (`@page { size: A4; margin: 14mm; }` added in `lab.css`, accurate DMM `AC_VOLTS` / `DMM_SOCKET_MODE_MISMATCH` descriptions, `verify:e2e` server prerequisite note, and `CONTRIBUTING_EXPERIMENTS.md` `optics`/`AC:*`/`3P:*`/`XF:*`/`2–48` char constraints).
- **Verification (directly observed after final code/doc edit):**
  - `npm run typecheck`: exit `0`; `npm test`: `50/50` engine (`10` files) + `9/9` benches (`1` file) + `8/8` web (`2` files) = `67/67` tests passing.
  - `npm run verify:docs`: `DOC PARITY OK`; `npm run verify:videos`: `SELF-TEST OK: 1 PASS, 4 KNOWN-BAD-RED` + all live catalog checks exited `0`.
  - `npm run build`: `10.76s`; `npm run build:offline`: `3,496.89 kB` (`dist-offline/index.html`).
  - Production `vite preview` + `npm run verify:e2e`: `ok: true`, all `34` practicals + `Freestyle` + Community JSON/CSV/Presenter verified, `consoleErrors: 0`, `pageErrors: 0`.
  - `npm run verify:offline`: `ok: true`, `bundleBytes: 3496885`, `externalRequests: 0`, `consoleErrors: 0`, `pageErrors: 0`.
  - Live dev server `http://127.0.0.1:5173/`: `HTTP 200`.

## [0.19.0] - 2026-12-13 17:48 IST (Brick 19 Complete — Community Experiment Schema, Export/Share, Offline Single-Bundle & Presenter Mode)
- **Declarative Schema Validator & Contribution Docs (`packages/engine/src/circuit/breadboard.ts`, `packages/benches/src/schema.ts`, `docs/CONTRIBUTING_EXPERIMENTS.md`):**
  - Exported `isValidBenchTerminal` from `@techne/engine` and built `validateCommunityPreset` / `exportPresetToJson` (`schemaVersion: "1.0"`) with iterative prototype-key scan, reserved ID guards, `https:`/`http:` URL checks, breadboard terminal + component pin/bound validation, field-level domain block checks across all 25 `BenchType` rigs, and compact single-domain serialization.
  - Added [`schema.test.ts`](file:///I:/Career/techne/packages/benches/tests/schema.test.ts) (`9/9` passing) round-tripping all `34/34` built-in syllabus practicals plus custom Voltage Divider / Cantilever Beam / 2-DOF Arm fixtures (`PASS`) and `KNOWN-BAD-RED` rejections (syntax, prototype keys at depth > 16, `javascript:` URL, invalid holes, negative resistance, zero `earlyVoltageV`, partial domain blocks).
- **CSV Export, Printable A4 Sheet, Community JSON Import/Share & Faculty Presenter Mode (`apps/web/src/lab/`, `store/labStore.tsx`, `App.tsx`, `styles/lab.css`, `SceneController.ts`):**
  - Implemented [`exportUtils.ts`](file:///I:/Career/techne/apps/web/src/lab/exportUtils.ts) with formula-safe CSV serialization (`buildObservationsCsv`, tested in `exportUtils.test.ts` including newline/whitespace formula prefixes), UTF-8 base64url `#preset=` share hash codec, and [`ObservationDeck.tsx`](file:///I:/Career/techne/apps/web/src/lab/ObservationDeck.tsx) `Export CSV` + `Print Sheet` buttons paired with `@media print` lab journal styling.
  - Added `Import JSON` modal (file picker, template loader, validation error list), `Export JSON`, URL `#preset=` hydration, and `Present` projector mode backed by container `ResizeObserver` in [`SceneController.ts`](file:///I:/Career/techne/apps/web/src/scene/SceneController.ts).
- **Independent Verifier Audit & Fixes (`Brick 19 Pro Verifier`, logged as `[2026-12-13 · LOG-09]` in `I:\Career\IMPROVS.md`):**
  - Resolved all 8 audit findings + visual `v12_presenter_mode.png` WebGL canvas resize frame flash (added immediate render inside `ResizeObserver` callback, hardened deep-nested prototype scan, strict field checks across all 23 domain config blocks, `250 V` HV range, `initialOptics` export round-trip, deduplicated `<option>` keys, `file://` share URL handling, and CSV newline/space neutralization).
- **Verification (directly observed after final edit):**
  - `npm run typecheck`: exit `0`; `npm test`: `50/50` engine + `9/9` benches + `8/8` web tests (`67` total).
  - `npm run build`: `9.57s`; `npm run build:offline`: `3,496.86 kB` (`dist-offline/index.html`); `npm run verify:docs`: `DOC PARITY OK`.
  - `npm run verify:e2e`: `ok: true`, `communitySchemaAndExport` (`customVout: 4.07`, CSV downloaded, print sheet & Presenter mode verified, `consoleErrors: 0`, `pageErrors: 0`).
  - `npm run verify:offline`: `ok: true`, `bundleBytes: 3496859`, `fileUrlLoaded: true`, `externalRequests: 0`, `consoleErrors: 0`, `pageErrors: 0`.

## [0.18.0] - 2026-12-13 17:23 IST (Brick 18 & Phase 5 Complete — AMRD-10 D-H Robot Arm & AMRD-11/12 Code Sandboxes)
- **Safe Expression Evaluator & Parity Helpers (`packages/engine/src/mechanics/expr_eval.ts`, `statics.ts`, `beams.ts`):**
  - Implemented zero-`eval` recursive-descent `evaluateMathExpression` supporting arithmetic, scientific unary/power precedence (`-2^2 = -4`, `2^-2 = 0.25`), trig, `rad`/`deg`, division-by-zero checks, and non-finite rejection.
  - Added single-source `evaluateVectorAlgorithmParity` (`ΣFx`, `ΣFy`, `R`, cyclic `θ_R`) and `evaluateBeamAlgorithmParity` (`R_A`, `R_B`) helpers tested across Vitest (`50/50` engine tests).
- **3D D-H Robot Manipulator, Editable D-H / IK UI & Code Sandboxes (`MechanicsRobotBench.ts`, `RobotKinematicsPanel.tsx`, `CodeMechanicsPanel.tsx`, `MechanicsSchematicTwin.tsx`, `MechanicsBench.ts`, `labStore.tsx`):**
  - Built interactive 3D articulated manipulator (`2R`, `3R Planar`, `3R Spatial`, `SCARA`, `Stanford`, `PUMA 6R`) with orthogonal $d_i/a_i$ links, `Revolute`/`Prismatic` joint housings, RGB $(X_i,Y_i,Z_i)$ frame triads, animated FK trajectory trace, dual orthographic `X-Z`/`X-Y` 2D projection, editable D-H table, and workspace-guarded IK solver.
  - Added live vector (`AMRD-11`) & beam reaction (`AMRD-12`) formula sandboxes with `Test Deg-Bug` and `Test Moment-Bug` injectors comparing user formulas directly against `@techne/engine`.
- **Independent Verifier Audit & Fixes (`Brick 18 Pro Verifier`, logged as `[2026-12-13 · LOG-08]` in `I:\Career\IMPROVS.md`):**
  - Hardened `expr_eval.ts` lookups with `Object.hasOwn` to block `Object.prototype` property access (`constructor(5)` / `toString`), unified vector/beam parity across 4 web callers to catch swapped `sin`/`cos` & missing `deg()`, cleared `T_0^n` glyph fallback, and verified exact failed-IK FK preservation + `[0.350, 0.250, 0.350]` target reach in E2E.
- **Verification (directly observed after final edit):**
  - `npm run typecheck`: exit `0`; `npm test`: `10/10` engine files (`50/50` tests) + `1/1` web file (`4/4` tests).
  - `npm run build`: `9.97s`; `npm run build:offline`: `3,448.47 kB`; `npm run verify:docs`: `DOC PARITY OK`.
  - `npm run verify:e2e`: `ok: true` across all **34/34 syllabus practicals** (`AP-01..11`, `BEEE-01..11*`, `AMRD-01..12` + `Freestyle`), `ikOk` (`0.86 µm`), `consoleErrors: 0`, `pageErrors: 0`.

## [0.17.0] - 2026-12-13 13:30 IST (Brick 17 — Interactive 3D Mechanics Rigs & 2D FBD Twins AMRD-01..09)
- **Presets & Declarative Types (`packages/benches/src/types.ts`, `packages/benches/src/amrd/practicals.ts`, `packages/benches/src/index.ts`, `apps/web/src/data/experiments.ts`):**
  - Exported shared `BenchType` union and declarative configurations for `AMRD-01..09` (`AMRD-01` Force Table, `AMRD-02` Polygon Force Board, `AMRD-03` Non-Concurrent Moment Bar, `AMRD-04` Lami Universal Table, `AMRD-05` Bell Crank Lever, `AMRD-06` Jib Crane, `AMRD-07` Parallel-Force Beam, `AMRD-08` Inclined Friction Plane, `AMRD-09` Restitution Drop Tower & 1D Collision Track).
- **3D Mechanics Apparatus, Panel Controls & 2D FBD/Polygon/SFD+BMD Twins (`MechanicsStaticsRigs.ts`, `MechanicsBench.ts`, `MechanicsLabPanel.tsx`, `MechanicsSchematicTwin.tsx`, `labStore.tsx`, `BenchViewport.tsx`, `ObservationDeck.tsx`, `App.tsx`):**
  - Built 8 tactile 3D apparatus assemblies with live `CanvasTexture` dial/paper updates, direct 3D raycast controls, real-time block sliding animation (`AMRD-08`) and geometric multi-bounce freefall/rebound (`AMRD-09`), synchronized 2D SVG engineering diagrams (`ArrowLine`, tip-to-tail polygon, space/force triangles, live SFD $V(x)$ / BMD $M(x)$, inclined FBD, restitution decay), and trial capture into `ObservationDeck`.
- **Independent Verifier Audit & Visual Polish (`Brick 17 Pro Verifier`, logged as `[2026-12-13 · LOG-07]` in `I:\Career\IMPROVS.md`):**
  - Fixed `AMRD-08` hanging pan cord string-conservation sign (`0.72 + fricSlideS * 0.45`), added ancestor `.visible` raycast filtering to `MechanicsBench3D.getInteractiveTargets()`, anchored the `AMRD-08` handwheel onto a pillow-block axle, shifted the `AMRD-06` readout clear of the weight stack + hid boom/tie when invalid, fixed `ObservationDeck` `mech_*` headers & `AMRD-01` `F1` capture key, and verified clean rendering across inspected PNGs (`v10_amrd01..09`).
- **Verification (directly observed after final edit):**
  - `npm run typecheck`: exit `0`; `npm test`: `10/10` engine files (`49/49` tests) + `1/1` web file (`4/4` tests).
  - `npm run build`: `10.66s`; `npm run build:offline`: `3,392.52 kB`; `npm run verify:docs`: `DOC PARITY OK`.
  - `npm run verify:e2e`: `ok: true` across all 31 practicals (`AP-01..11`, `BEEE-01..11*`, `AMRD-01..09`), `consoleErrors: 0`, `pageErrors: 0`, proving `AMRD-04` half-plane rejection, `AMRD-06` triangle check, `AMRD-07` UDL + Cantilever reactions, `AMRD-08` repose slip vs `glass_glass` hold, and `AMRD-09` drop + 1D impact (`v1=1.42 m/s`, `v2=1.62 m/s`, `ΔK=1.86 J`) capture.

## [0.16.0] - 2026-12-13 13:08 IST (Brick 16 — AMRD Mechanics Statics, Beams, Dynamics & D-H Kinematics Kernel)
- **Headless Physics Kernel (`packages/engine/src/mechanics/`, re-exported in `packages/engine/src/index.ts`):**
  - `statics.ts` (`AMRD-01..06, 11`): Coplanar concurrent & non-concurrent force system resolution, polygon tip-to-tail vertices, force-table center-pin contact check, Varignon perpendicular distance & X/Y line-of-action intercepts, Lami's theorem with half-plane/collinear guards, 90°/arbitrary-angle Bell Crank Lever moments & fulcrum reaction, and Jib Crane 2×2 equilibrium matrix solver via shared `DenseMatrixSystem` (compression vs tension signs & triangle inequality checks).
  - `beams.ts` (`AMRD-07, 12`): Statically determinate beam reactions for `Roller`, `Hinge`/`Pin`, and `Fixed` (cantilever / overhanging) supports under point forces (angled/vertical), applied couples, UDL, UVL, and trapezoidal loads, plus analytical SFD $V(x)$ / BMD $M(x)$ sampler with zero-shear bisection and unrestrained dual-roller `Fx` guards.
  - `dynamics.ts` (`AMRD-08, 09`): Inclined-plane Coulomb friction (`STATIC` / `SLIPPING_UP` / `SLIPPING_DOWN`, angle of repose $\tan^{-1}\mu_s$, coupled pulley pan inertia `m_block + m_pan`, surface presets), vertical drop restitution sequence (`h_k = h_1 e^{2k}`, over-unity `h_2 > h_1` rejection), and 1D direct impact solver.
  - `kinematics.ts` (`AMRD-10`): Standard D-H transformation chain ($A_i = R_z(\theta)T_z(d)T_x(a)R_x(\alpha)$), 6 robot presets (`planar_2r`, `planar_3r`, `articulated_3r`, `scara_rrpr`, `stanford_6dof`, `puma_6r`), 6×N geometric Jacobian, closed-form 2R IK, and DLS Levenberg-Marquardt N-DOF pose IK via `DenseMatrixSystem`.
- **Independent Verifier Audit & Fixes (`Brick 16 Pro Verifier`, logged as `[2026-12-13 · LOG-06]` in `I:\Career\IMPROVS.md`):**
  - Fixed `solveInverseKinematics` $180^\circ$ antipodal orientation saddle (`rotErr` switched to exact geodesic $\arccos((\operatorname{tr}(R_{\text{des}}R_{\text{cur}}^T)-1)/2)$ with $(R_\Delta + I)$ eigenvector escape) and bypassed `[-180, 180]` signed wrapping on bounded mechanical joint stops; tightened gimbal-lock threshold (`1e-12`), aligned default `posTolM = 1e-6`, guarded `bounceCount: NaN`, and refined beam discontinuity `eps`.
- **Verification (directly observed after final edit):**
  - `npm run typecheck`: exit `0` across `@techne/engine`, `@techne/benches`, `@techne/web`.
  - `npm test`: `@techne/engine` `10/10` files (`49/49` tests including `7/7` in `packages/engine/tests/mechanics.test.ts` covering `< 1e-6 m` D-H round-trips & `KNOWN-BAD-RED` cases) + `@techne/web` `1/1` file (`4/4` tests).
  - `npm run build`: `✓ built in 10.23s`.

## [0.15.1] - 2026-12-13 12:35 IST (AP-09 Hardware Upgrade — LEAI-50 / PC-101 Planck's Constant Measuring Instrument)
- **Trigger & Root-Cause Log:** Talha identified that `AP-09` had collapsed into an abstract box + wavelength/voltage sliders rather than the real lab instrument; logged `[2026-12-13 · LOG-05]` in `I:\Career\IMPROVS.md` and replaced the rig with the **LEAI-50 / PC-101 Planck's Constant Measuring Instrument** matching [`https://www.youtube.com/watch?v=MJdZdlC6j8s`](https://www.youtube.com/watch?v=MJdZdlC6j8s) (`Plank's Constant`, Autonomous Academy, `412s`, verified via `verify_videos.mjs`).
- **Physics & Preset Upgrade (`packages/engine/src/optics/interference.ts`, `packages/benches/src/types.ts`, `packages/benches/src/ap/practicals.ts`, `apps/web/src/data/experiments.ts`, `data/practicals_catalog.json`, `docs/LAB_VIDEOS.md`):**
  - Extended `solvePlanckPhotocell` with inverse-square `(30/d)^2` lamp irradiance, `lampIntensityPct` scaling, open-aperture broadband `385 nm` emission when `filterInstalled === false`, `voltageDirection: 'forward'` saturation plateau (`isNullPoint: false`), `currentMultiplier` (`1 | 0.1 | 0.01 | 0.001`) `1.999` overrange detection (`displayOverflow`, `displayString = '1   '`), and `powerOn: false` meter zeroing; added regression tests in `packages/engine/tests/optics.test.ts`.
- **3D Apparatus, 2D Mirror & Schematic Twin (`apps/web/src/benches/OpticsBench2.ts`, `apps/web/src/scene/BenchViewport.tsx`, `apps/web/src/instruments/PlanckPhotocellPanel.tsx`, `apps/web/src/schematic/SchematicSync.tsx`, `apps/web/src/store/labStore.tsx`):**
  - Rebuilt the `planckGroup` 3D rig with sloped cream steel housing + silkscreen circuit faceplate, live 4-digit red 7-segment canvas (`CURRENT (uA)` / `VOLTAGE (V)` toggle), `CURRENT MULTIPLIER` rotary switch, `LIGHT INTENSITY` knob, draggable 3D `VOLTAGE ADJUSTOR` pot, `VOLTAGE DIRECTION` (`(-) Retarding` / `(+) Forward`) reversing switch, `POWER ON/OFF` rocker + amber pilot LED, `20–40 cm` millimeter scale, brass phototube drawtube with physically mountable/removable glass filter caps + 6-lens rack, and rear helical coiled-cord sliding lamp carriage.
  - Resolved all 4 read-only Verifier geometry/silkscreen catches (chassis `-Math.PI / 2` front orientation + `faceHolder` `+Z` normal offset, dynamic helical coiled cable disposal/regeneration, widened `railBase`, and cleared faceplate schematic bounds).
- **Verification (directly observed):**
  - `npm test`: `9/9` engine test files (`42/42` tests) + `1/1` web test file (`4/4` tests) passed.
  - `npm run typecheck`: exit `0`; `npm run build`: `10.80s`; `npm run build:offline`: `3,286.93 kB`; `npm run verify:docs`: `DOC PARITY OK`.
  - `npm run verify:e2e`: `ok: true`, `planckErr: 0.03`, `consoleErrors: 0`, `pageErrors: 0`; visually inspected rendered screenshot `v7_ap09_planck.png`.

## [0.15.0] - 2026-12-13 12:24 IST (Brick 15 & Phase 4 Complete — AP-08 SEM & AP-11 TEM Electron Microscopy Simulator)
### Added / Changed
- **Relativistic Electron Optics & SAED Physics (`packages/engine/src/sensors/electron_microscopy.ts`, `index.ts`, `tests/electron_microscopy.test.ts`):**
  - Built relativistic de Broglie wavelength (`electronWavelengthPm`: `2.508 pm` at `200 kV`, `4.176 pm` at `80 kV`, `8.589 pm` at `20 kV`), Kanaya-Okayama penetration depth `kanayaOkayamaRangeUm()`, coupled working-distance/kV/aperture/condenser PSF defocus & anisotropic stigmator model `solveElectronMicroscope()`, SE vs BSE $Z$-contrast modeling across `au_nanoparticles` (FCC), `al_cu_grain` (FCC), and `si_microchip` (Diamond-Cubic), and SAED Bragg ring equation $R_{hkl}\cdot d_{hkl} = L\cdot\lambda_e$ (`recoverDFromSaedRingNm`).
- **3D Cutaway SEM / TEM Column Workbench (`ElectronScopeBench.ts`, `packages/benches/src/ap/sensors.ts`, `types.ts`, `index.ts`, `instruments3d.ts`, `BenchViewport.tsx`):**
  - Built `ElectronScopeBench3D` featuring an electron gun HV turret, cutaway column barrel (`THREE.DoubleSide`), condenser/objective copper coils, movable aperture rod, glowing electron beam cone, motorized X/Y/WD specimen stage, angled front CRT phosphor viewing hood (`SRGBColorSpace` texture showing Bright-Field particles & SAED diffraction rings cleanly unoccluded), telemetry OLED console, and 3 clickable column targets filtered strictly by `getInteractiveTargets()`.
- **Procedural Micrograph, Stigmator, SAED Console & 2D Twins (`ElectronScopePanel.tsx`, `SchematicSync.tsx`, `ObservationDeck.tsx`, `labStore.tsx`, `App.tsx`):**
  - Built `<ElectronScopePanel />` with real-time anisotropic SVG Gaussian PSF blur (`stdDeviation="blurPxX blurPxY"`), magnification zoom (`500×–50k×`) + stage X/Y pan + multi-scale nanoparticles visible even at `50,000×` Bright-Field, dynamic $Z$-contrast BSE rendering, SAED diffraction rings & $d_{hkl}$ recovery table, plus live forward electron ray crossover schematic in `SchematicSync`.
  - Resolved all 9 read-only `pro` Verifier catches before push: repositioned TEM CRT phosphor disc cleanly in front of `projTube` (`0%` occlusion), added `50k×` nanoparticles, fixed `24 mm` detector scaling in 2D & 3D so Camera Length $L$ and kV physically resize rendered SAED rings, fixed & centered the circular scale bar (`11.1 mm`), switched PSF `<filter>` to `userSpaceOnUse`, prevented overfocused ray reversal in `SchematicSync`, normalized BSE contrast from `bseContrastRatio`, included `condenserPct`/`apertureUm` in OLED keys & physics, and expanded unit tests for `al_cu_grain`, `si_microchip`, and `NaN`/fallback resilience.
### Verification
- `npm test`: `@techne/engine` `9` files / `42/42` passed (`791ms`, incl. `electron_microscopy.test.ts` 3/3); `@techne/web` `wireRouter.test.ts` `4/4` passed (`473ms`).
- `npm run typecheck`, `npm run build` (`10.34s`), `npm run build:offline` (`9.76s`, `3,253.27 kB` `dist-offline/index.html`), and `npm run verify:docs` (`DOC PARITY OK`): all exited `0`.
- `npm run verify:e2e`: passed across all **22 BEEE + Applied Physics practicals & Freestyle** (`ok: true`, `0` console/page errors; `AP-08` `SHARP FOCUS (3.8 nm)` -> `DEFOCUS` on WD shift; `AP-11` Bright-Field `50k×` nanoparticles + SAED `R₁₁₁ = 6.39 -> 12.78 mm` doubling verified on both telemetry and rendered `<circle>` `r` + `80 kV` expansion `21.28 mm`); inspected `v9_ap08_sem.png` and `v9_ap11_tem_saed.png`.

---

## [0.14.0] - 2026-12-13 12:08 IST (Brick 14 Complete — AP-02 Pt100 RTD, AP-05 Hall Effect & AP-06 Ultrasonic Distance Meter)
### Added / Changed
- **Sensors & Solid-State Physics Kernel (`packages/engine/src/sensors/solid_state.ts`, `index.ts`, `tests/sensors.test.ts`):**
  - Built `AP-02` IEC 60751 Callendar-Van Dusen Pt100 solver (`pt100ResistanceOhms`, sub-zero Newton-Raphson & inverse quadratic `recoverPt100TempC` matching `< 0.05 Ω`, Wheatstone bridge null differential `solvePt100` with 2-wire uncompensated lead fault `+1.5 Ω`, and OLS `regressPt100Alpha`).
  - Built `AP-05` Hall Effect solver (`HALL_SAMPLES` for `ge_p`, `ge_n`, `inas_n`; `solveHallEffect` with odd-symmetric electromagnet saturation $f(-I) = -f(I)$, Lorentzian Gaussmeter fringe rolloff, sign flip under coil reversal or crystal swap; OLS `regressHallCoefficient`).
  - Built `AP-06` Ultrasonic Time-of-Flight solver (`airSpeedOfSoundMs`, `solveUltrasonic` with specular reflector tilt & near-field blind-zone models, Nyquist-safe `generateUltrasonicScope` `1400`-sample TX/RX envelope generator, and `regressUltrasonicSpeed`) with finite/`NaN` guards across all entrypoints.
- **Dedicated 3D Sensor Benches & Strict Isolation (`SensorBench.ts`, `packages/benches/src/ap/sensors.ts`, `types.ts`, `index.ts`, `instruments3d.ts`, `BenchViewport.tsx`):**
  - Built `SensorLabBench3D` rendering strictly isolated apparatus per lab: `AP-02` (glowing heated oil bath, rotating magnetic stirrer bar, rising mercury thermometer, Pt100 sheath, Wheatstone bridge OLED & clickable stirrer/3-wire toggles), `AP-05` (U-core electromagnet with polarity-flipping N/S LEDs, sliding crystal probe wand & Gaussmeter/mV OLED), and `AP-06` (stamped millimeter track, TX/RX piezo horns, sliding & tilting reflector trolley, wavefront rings & unobstructed OLED timer console).
  - Kept unused DC, AC, and optical hardware hidden and guarded raycasts with `getInteractiveTargets()` ancestor visibility checks.
- **Sensor Controls, Echo Oscilloscope & 2D Twins (`Pt100Panel.tsx`, `HallEffectPanel.tsx`, `UltrasonicPanel.tsx`, `SchematicSync.tsx`, `ObservationDeck.tsx`, `labStore.tsx`, `App.tsx`):**
  - Built `<Pt100Panel />`, `<HallEffectPanel />`, and `<UltrasonicPanel />` (live 40 kHz Echo Scope + OLS regressions) plus synchronized Wheatstone diamond bridge, Lorentz Hall probe, and acoustic TOF 2D twins.
  - Resolved every read-only `pro` Verifier finding pre-push: partitioned Hall trials per `sampleId` so crystal thickness $t$ never cross-contaminates, added zero-field & `-0.0 A` polarity guards, upgraded echo trace to `1400` Nyquist-safe samples with non-clipping `360 mV` scale & duplicate distance deduplication, gated top-deck `recordObservation()` by `u.echoDetected`, anchored `ObservationDeck` `maxY` at `0` for all-negative data, added `NaN`/sub-zero Pt100 tests, skipped empty ELK runs on sensor/optics benches, and moved `AP-06` 3D OLED out from behind the TX pedestal.
### Verification
- `npm test`: `@techne/engine` `8` files / `39/39` passed (`989ms`, incl. 3 expanded test suites in `sensors.test.ts`); `@techne/web` `wireRouter.test.ts` `4/4` passed (`608ms`).
- `npm run typecheck`, `npm run build` (`10.51s`), `npm run build:offline` (`11.36s`, `3,221.34 kB` `dist-offline/index.html`), and `npm run verify:docs` (`DOC PARITY OK`): all exited `0`.
- `npm run verify:e2e`: passed across all 20 modes (`ok: true`, `0` console/page errors; `AP-02` `138.505 Ω` null balanced & `103.96 °C` 2-wire fault; `AP-05` `±13.75 mV` polarity reversal, per-sample isolation & `n = 2.00e+21 m⁻³ (n-type)`; `AP-06` `c = 343.21 m/s`, duplicate capture dedup & `40°` `SPECULAR ECHO LOST`); inspected `v8_ap02_pt100.png`, `v8_ap05_hall.png`, and `v8_ap06_ultrasonic.png`.

---

## [0.13.0] - 2026-12-13 08:40 IST (Brick 13 Complete — AP-01 Wedge Film, AP-03 Laser Diffraction, AP-04 Optical Fibre NA, AP-09 Planck Photocell & AP-10 Newton's Rings)
### Added / Changed
- **Pure Optics Physics Kernel (`packages/engine/src/optics/interference.ts`, `index.ts`, `tests/optics.test.ts`):**
  - Built Traveling Microscope Vernier / Micrometer scale solver & validator (`toVernierReading`, `validateVernierReading` enforcing `0.5 mm` MSD + integer `0..49` VSR × `0.01 mm` LC and rejecting `KNOWN-BAD-RED` non-discrete/misread/NaN inputs).
  - Implemented `AP-01` (`solveWedgeFilm`, `wedgeIntensityAtX`, `computeWedgeThicknessUm` with `<= 0` guards), `AP-10` (`solveNewtonsRings`, `newtonsRingIntensityAtOffset`, OLS `regressNewtonsRings` matching $D_n^2 = 4n\lambda R/\mu$ within `<0.1%` and liquid drop $1/\sqrt{\mu}$ shrinkage), `AP-03` (`solveDiffractionGrating` $d\sin\theta_m = m\lambda$), `AP-04` (`solveOpticalFibreNA` $NA = D/\sqrt{4L^2+D^2}$), and `AP-09` (`solvePlanckPhotocell`, OLS `regressPlanckFromStopping` recovering CODATA $h$ within `<0.1%` and zero emission below $\phi_0$ at `850 nm`).
- **3D Interference, Laser & Planck Photocell Benches (`OpticsBench2.ts`, `practicals.ts`, `BenchViewport.tsx`, `instruments3d.ts`):**
  - Built `OpticsLabBench3D` with 3 isolated sub-benches (`optics_microscope`, `optics_laser`, `optics_planck`), clickable 3D pipette/laser/filter-wheel (`Optics2PickAction`), translating microscope carriage & rotating micrometer drum, diffraction order beams & optical fibre acceptance cone with matching screen color, vacuum photocell + OLED microammeter console, and ancestor-visibility-filtered `getInteractiveTargets()`.
  - Hid all unused DC equipment (`PHY 8240D`, `DMM`, `Breadboard`, `FGEN/CRO`, `ComponentFab`) across all 5 optical labs (`AP-07` preserved untouched).
- **Interactive Controls, Concentric Sodium Eyepiece & Optical Twins (`OpticsMicroscopePanel.tsx`, `LaserFibrePanel.tsx`, `PlanckPhotocellPanel.tsx`, `SchematicSync.tsx`, `ObservationDeck.tsx`, `labStore.tsx`, `App.tsx`):**
  - Built `<OpticsMicroscopePanel />` (concentric circular Sodium 5893Å rings for `AP-10` vs parallel fringes for `AP-01` behind fixed Ramsden crosshairs, zoomed Vernier scale SVG, self-read validation & Air/Water diameter shrinkage comparison), `<LaserFibrePanel />`, and `<PlanckPhotocellPanel />` (reverse stopping-potential null detector & OLS $h$ calculation).
  - Resolved all 6 read-only `pro` Verifier catches before push: aligned `"Record Reading"` X/Y quantities/units across all 5 labs, aligned `AP-01` initial carriage (`18.0 mm`) & duplicate-fringe guard, keyed optics panels on `${experimentId}-${resetCount}`, displayed symmetric `±2` diffraction orders on the 2D schematic, synchronized `NULL POINT` badge current (`0.01 μA`) with OLED & readout, added Three.js ray mesh disposal + `AP-04` screen color match + `632.8 nm` start, and added `Frequency (10¹⁴Hz)` / `Condition` headers in `ObservationDeck`.
### Verification
- `npm test`: `@techne/engine` `7` files / `36/36` passed (`739ms`, including 5 tests in `optics.test.ts`); `@techne/web` `wireRouter.test.ts` `4/4` passed (`502ms`).
- `npm run typecheck`, `npm run build` (`10.03s`), `npm run build:offline` (`8.37s`, `3,175.22 kB` `dist-offline/index.html`), and `npm run verify:docs` (`DOC PARITY OK`): all exited `0`.
- `npm run verify:e2e`: passed across all 17 experiments (`ok: true`, `0` console/page errors; `AP-10` R = `1004.16 mm` with Vernier misread rejection & `0.8624` Water/Air shrinkage; `AP-01` `18.00 mm` start + duplicate-stop reject + `Reset` clear; `AP-03` λ = `532.0 nm`; `AP-04` Silica `NA = 0.2157`; `AP-09` `850 nm` threshold block + `h` regression error `0.03%`); visually inspected `v7_ap10_newton.png`, `v7_ap03_laser.png`, and `v7_ap09_planck.png`.

---

## [0.12.0] - 2026-12-13 08:21 IST (Brick 12 & Phase 3 Complete — BEEE-07 Transformer OC/SC, BEEE-08 Explodable DC Machine Cut-Out & BEEE-11* Cross-Check)
### Added / Changed
- **Electrical Machines & Cross-Check Physics (`packages/engine/src/circuit/machines.ts`, `breadboard.ts`, `index.ts`, `tests/machines.test.ts`):**
  - Built `solveTransformerBench()` (wrapper over `solveACPhasor` with `transformer_t` T-equivalent + post-$Z_1$ core voltage $V_1 - I_1 Z_1$ for exact OC core loss $W_0$, SC copper loss $W_{sc}$, and direct LOAD $\eta\%$) and `estimateEfficiencyFromOCSC()`.
  - Built `solveDCMachine()` (KVL + magnetic saturation $\Phi(I_f)$ + steady-state torque balance covering field-weakening speed increase, `KNOWN-BAD-RED` open-field runaway `> 3500 RPM`, and DC Generator mode) plus `solveBridgeCrossCheck()`.
  - Registered `XF:VAR_P1..XF:LOAD_B` in `createDefaultBenchRegistry()`.
- **Dedicated 3D Transformer & Explodable DC Machine Cut-Out (`MachinesBench.ts`, `BenchViewport.tsx`, `instruments3d.ts`):**
  - Built `MachinesBench3D`: `BEEE-07` (Variac console -> laminated E-I steel transformer with pri/sec copper bobbins -> OC/SC/Load rack + glowing load resistor) and `BEEE-08` (interactive starter/field-breaker console + **explodable 3D DC Machine Cut-Out** revealing 4 wound stator poles, 12-coil slotted armature, 12-segment copper commutator, stationary carbon brushes, and RPM-synced spinning fan).
  - Strictly isolated DC PSU/DMM/Breadboard/Optical gear off the desk for `transformer` & `dc_machine` benches (`getInteractiveTargets()`).
- **Interactive Controls & Analytical Parity (`TransformerBenchPanel.tsx`, `DcMachineBenchPanel.tsx`, `CrossCheckPanel.tsx`, `SchematicSync.tsx`, `ObservationDeck.tsx`, `labStore.tsx`, `App.tsx`, `practicals.ts`):**
  - Added `<TransformerBenchPanel />`, `<DcMachineBenchPanel />` (switching `V_a` to `Gen R_L` cleanly in Generator mode), and `<CrossCheckPanel />` for **`BEEE-11*`**.
  - Resolved every `pro` Verifier audit catch pre-push: corrected `lowerCradle`/`upperShell` `CylinderGeometry` `thetaStart` and fan blade rotation sign in `MachinesBench3D`, aligned `pCoreW` to post-$Z_1$ core node (`OC+SC Pred 79.83%` vs `Direct 79.74%`), wired `BEEE-07` secondary topology (`SC` / `LOAD` / `OC`) directly to actual 3D patch cords, fixed `Pull RL` lookup (`A18/A26` fallback) in `CrossCheckPanel`, and included `dcMachine.fieldOpenFault` + `transformer.mode` in `topologyMatchesTarget` dependencies.
### Verification
- `npm test`: `@techne/engine` `6` files / `31/31` passed (`697ms`); `@techne/web` `wireRouter.test.ts` `4/4` passed (`515ms`, zero `BEEE-07` chassis collisions).
- `npm run typecheck`, `npm run build` (`8.71s`), `npm run build:offline` (`7.29s`, `3,114.71 kB` `dist-offline/index.html`), and `npm run verify:docs` (`DOC PARITY OK`): all exited `0`.
- `npm run verify:e2e`: passed (`ok: true`, `0` console/page errors across all **12 experiments** including `BEEE-07` `61.8 W` core / `44.7 W` copper / `79.74%` vs `79.83%` eff, `BEEE-08` `1451 -> 2101 RPM` field weakening, `3588 RPM` open-field runaway alarm, `218.2 V` generator output, and `BEEE-11*` `EXACT PARITY` `2.8e-5 V` both loaded and after `Pull RL`); inspected `v6_beee07_xfmr.png`, `v6_beee08_dcmotor.png`, and `v6_beee11_crosscheck.png`.

---

## [0.11.0] - 2026-12-13 08:05 IST (Brick 11 Complete — BEEE-05 Series RLC Resonance & BEEE-06 3-Phase Star/Delta Benches)
### Added / Changed
- **AC Phasor & Two-Wattmeter Extensions (`packages/engine/src/circuit/ac_phasor.ts`, `breadboard.ts`, `types.ts`, `tests/ac_phasor.test.ts`):**
  - Added `terminalVoltages` to `ACPhasorSolution` and optional physical bench `wires` routing onto `solveThreePhaseSystem` (`3P:R_SUP..N_SUP`, `3P:Z1_A..Z3_B`) so removing any Star/Delta cord directly alters MNA branch currents and voltages.
  - Added exact Two-Wattmeter readings (`wattmeter1W`, `wattmeter2W`), `Math.max(1e-6, frequencyHz)` guard, and registered `AC:*` & `3P:*` bench terminals in `createDefaultBenchRegistry()`.
- **Dedicated Heavy AC & 3-Phase 3D Benches + Strict Equipment Isolation (`ACPowerBench.ts`, `instruments3d.ts`, `SceneController.ts`, `BenchViewport.tsx`, `labStore.tsx`):**
  - Built `ACPowerBench3D` rendering strictly active apparatus: `BEEE-05` (`AC Variable Source`, `R/L/C` clickable decade boxes, Digital AC True-RMS Ammeter & Phase Meter) or `BEEE-06` (`415V 3-Phase RYBN Variac`, clickable 3D MCB breakers, Star/Delta changeover patch bank, 3 incandescent load columns glowing proportionally to `iPh^2 * R_branch`).
  - Hid unused DC `PHY 8240D`, `DMM`, `Breadboard`, `OpticalRail`, `FGEN/CRO`, and `ComponentFab` across `BEEE-05` & `BEEE-06`; partitioned Three.js raycasting with `getInteractiveTargets()` so invisible equipment never captures hover/click events.
- **Interactive Controls & Live AC/3-Phase Schematics (`AcRlcBenchPanel.tsx`, `ThreePhaseBenchPanel.tsx`, `SchematicSync.tsx`, `ObservationDeck.tsx`, `App.tsx`, `practicals.ts`):**
  - Built `<AcRlcBenchPanel />` (resonance/phase Bode SVG up to `6000 Hz` covering `f_r` up to `4799 Hz`, `Tune f_r`, R/L/C decade selectors, `AMM` current, `Q · BW` tile, `V_R/V_L/V_C`) and `<ThreePhaseBenchPanel />` (Star `Y` vs Delta `Δ` changeover re-patching 3D wires, `R/Y/B/N` MCB breakers, unbalance factor slider, `V_L/V_ph`, `I_L/I_ph`, Two-Wattmeter `W1+W2`).
- **Blind `pro` Verifier Audit & Fixes Resolved Pre-Push:**
  - Fixed hidden-mesh Three.js raycast leak (`getInteractiveTargets()`), routed `BEEE-06` through live `3P:*` `wires` MNA instead of pin-presence shortcuts, read `AMM` instead of `RBOX`, extended RLC curve to `6000 Hz`, displayed `W1+W2` separately from `totalActivePowerW` on 3D rack, included `unbalanceFactorR` on Lamp 1 glow, moved `setWires` out of `setThreePhase` state updater, and hid `N` breaker in Delta mode.
### Verification
- `npm test`: `@techne/engine` `5` files / `28/28` passed (`728ms`, verifying balanced/unbalanced Two-Wattmeter `W1+W2 = P`, wired Star ratio `1.732`, `KNOWN-BAD-RED` broken Star bridge `I_PH1 < 1e-6 A`, and wired/open `BEEE-05` RLC loop); `@techne/web` `wireRouter.test.ts` `4/4` passed (`530ms`, `0` AC/3-phase chassis collisions).
- `npm run typecheck`, `npm run build` (`9.09s`), `npm run build:offline` (`8.41s`, `3,066.22 kB` `dist-offline/index.html`), and `npm run verify:docs` (`DOC PARITY OK`): all exited `0`.
- `npm run verify:e2e`: passed (`ok: true`, `0` console/page errors; `BEEE-05` `147.2 -> 498.7 mA`, `0.3 deg`, `RESONANCE LOCK`, `4799 Hz` boundary lock, hidden `cam-psu` & `component-fab-btn`; `BEEE-06` Star `1.732 / 1.000`, open Line R `I_R = 0 A / I_N = 4.28 A`, Delta `1.000 / 1.732` with `N` breaker hidden); visually inspected `v5_beee05_rlc.png` and `v5_beee06_3phase.png`.

---

## [0.10.0] - 2026-12-13 07:45 IST (Brick 10 Complete — BEEE-01 Safety/Color Codes Lab & BEEE-10 CE BJT Amplifier with Transient CRO)
### Added / Changed
- **EIA 4-Band Color Decoder & Breadboard Terminals (`packages/engine/src/circuit/resistor_codes.ts`, `breadboard.ts`, `index.ts`):**
  - Added deterministic `EIA_BAND_COLORS`, `encodeOhmsTo4Band`, `decode4BandToOhms`, and `validate4BandAgainstOhms` utilities.
  - Registered `FGEN:SIG+`, `FGEN:GND`, `CRO:CH1`, `CRO:CH2`, and `CRO:GND` in `createDefaultBenchRegistry()`.
- **Practical Presets (`packages/benches/src/beee/practicals.ts`, `types.ts`, `index.ts`, `apps/web/src/data/experiments.ts`):**
  - Added **`BEEE-01` · Safety, Color Codes & Instruments** (`R1=1k`, `R2=470`, `R3=2.2k`, `D1` across the DIP trench on `G10–G16`, closed switch `SW1`, DMM `OHMS` mode with `PHY 8240D` OFF).
  - Added **`BEEE-10` · CE BJT Voltage Amplifier & CRO** (`Q1` NPN `betaF=120`, voltage divider `R1/R2`, `Rc/Re`, coupling/bypass caps `Cin/Ce/Cout`, load `RL`, Function Generator + Dual-Trace CRO wired across the board).
- **Interactive Controls, 3D FGEN/CRO Rack Unit & Bench Clearance (`SignalScopeRack.tsx`, `ResistorCodeLab.tsx`, `instruments3d.ts`, `SceneController.ts`, `BenchViewport.tsx`, `labStore.tsx`, `App.tsx`):**
  - Built 3D **FGEN / DUAL-TRACE CRO** rack (`3.3 x 1.35 x 1.55` at `z = -2.35`) with phosphor CRT canvas synced live to Backward-Euler `solveTransient()` over 3 AC cycles and obstacle registration (`FGEN_CRO`).
  - Built `<SignalScopeRack />` (`15mV Linear` / `180mV Overdrive`, frequency selector, SVG dual-trace CRO computing clipping from steady-cycle rail dwell/asymmetry without `Math.clamp`) and `<ResistorCodeLab />`.
  - Adjusted `PHY 8240D` breadboard X position (`-5.2, 0, -0.95`), `overview` framing, and `drawDmmLcd` `maxWidth` scaling so left-rail patch leads clear the PSU chassis AABB and 4-digit Ohm values render without left cropping.
### Verification
- `npm test`: `@techne/engine` `5` files / `26/26` passed (`ce_amplifier.test.ts` verified Class-A linear gain `>50`, `180 mV` $V_{CE(sat)}$/cutoff clipping `<=12.05 V` & `>0.5 V`, and `KNOWN-BAD-RED` `10 kOhm` vs `1 kOhm` band mismatch); `@techne/web` `3/3` `wireRouter.test.ts` passed (all `BEEE-10` cables route with `0` `PHY8240D`/`FGEN_CRO`/`DMM`/`BREADBOARD_830` intersections).
- `npm run typecheck`, `npm run build`, `npm run build:offline` (`3,009.58 kB` `dist-offline/index.html`), and `npm run verify:docs`: all exited `0`.
- `npm run verify:e2e`: passed (`ok: true`, `0` console/page errors; `BEEE-01` `1000 Ohm` + decoder match/mismatch; `BEEE-10` `V_CQ = 5.76 V`, `|Av| = 168x` `CLASS-A LINEAR` at `15 mV` -> `9.55 Vpp` `CLIPPING DISTORTION` at `180 mV`; inspected `v4_beee01.png` and `v4_beee10_clipping.png`).

---

## [0.9.0] - 2026-12-13 07:24 IST (Brick 09 Complete — Complex AC Phasor MNA Solver for RLC Resonance, Transformer OC/SC & 3-Phase Star/Delta)
### Added / Changed
- **Complex AC Phasor MNA Engine (`packages/engine/src/circuit/ac_phasor.ts`, `index.ts`):**
  - Built pure complex nodal admittance solver $Y(\omega)\mathbf{V} = \mathbf{I}$ (`solveComplexLinearSystem` with partial pivoting) supporting `resistor`, `capacitor`, `inductor`, `impedance`, `switch`, `ac_voltage_source`, `ac_current_source`, and 4-terminal `transformer_t` T-equivalent with explicit shunt core-loss + magnetizing branch $R_c \parallel j\omega L_m$.
  - Built `sweepSeriesRLC()` computing exact resonance $f_r = \frac{1}{2\pi\sqrt{LC}}$, $Q$-factor, bandwidth, complex impedance phase, and coil/capacitor voltage magnification.
  - Built `solveThreePhaseSystem()` solving full balanced/unbalanced Star (`Y`) & Delta (`Δ`) networks via complex MNA, supporting explicit open-line and floating-neutral faults (`openLines`).
- **Verification Suite (`packages/engine/tests/ac_phasor.test.ts`):**
  - Verified RLC resonance ($f_r = 1591.55\ \text{Hz}$, $Q = 10$, $\phi = 0^\circ$, $V_L = V_C = 100\ \text{V}$), Transformer OC core loss (`55..70 W`) & secondary voltage (`115 V`) + SC copper loss (`> 20 W`) with complex power balance error `< 1e-6 VA` + `KNOWN-BAD-RED` infinite-$R_c$ core-loss collapse, 3-Phase Star ($V_L/V_{ph} = \sqrt{3} \pm 0.001$) & Delta ($I_L/I_{ph} = \sqrt{3} \pm 0.001$), and `KNOWN-BAD-RED` open-line asymmetry across all 3 line currents & neutral current.

---

## [0.8.2] - 2026-12-13 07:22 IST (Floating Searchable Component Bubble FAB, HV Unlock & Zero-Hairpin Direct Breadboard Leads)
### Added / Changed
- **Floating `+ Add Part` Bubble & 3D Hole Placement (`apps/web/src/lab/ComponentFab.tsx`, `BenchViewport.tsx`, `App.tsx`):**
  - Replaced the right-deck `Parts` tab with a sleek bottom-right floating `+ Add Part` bubble opening a collapsible, searchable, scrollable component menu (`Resistor`, `Capacitor`, `Inductor`, `PN Diode`, `Zener`, `NPN BJT`, `NMOSFET`, `Switch`) with E12 quick presets, custom numeric input, and 1-click **`Click 3D Holes`** placement directly onto the 830-hole board.
  - Added a bottom-left floating inspector pill (`edit value`, `toggle switch`, `remove part`) upon selecting any placed component.
- **Zero-Hairpin Direct Breadboard Leads (`apps/web/src/scene/wireRouter.ts`, `BreadboardBench.ts`, `WireHarness3D.ts`):**
  - Fixed `BREADBOARD_830` obstacle top (`BOARD_H`) and upward stem exit so `PHY8240D`/`DMM` -> breadboard leads route via smooth direct catenaries instead of falling into desk-corridor hairpins; seated banana ferrule boots cleanly along connector normals; lifted `DESK_WIRE_Y = 0.18` with floor-undershoot refinement (`minY >= 0.055`).
- **`PHY 8240D` `0–30 V Spec` + Unlockable `HV (0–250 V)` Toggle (`PhysitechPHY8240D.tsx`):**
  - Preserved real `0–30 V` Physitech `PHY 8240D` lab limit by default while adding `0–30V SPEC · Unlock HV` (`0–250 V`, `5 V` coarse step) and removing the `30 V` LED display clamp (`<= 999.9 V`).
### Verification
- `npm test`: `20/20` `@techne/engine` tests + `2/2` `wireRouter.test.ts` checks (`0` collisions, `minY >= 0.04`, `KNOWN-BAD-RED` catches naive Bezier).
- `npm run typecheck`, `npm run build`, and `npm run verify:e2e`: passed (`0` console/page errors; confirmed `Click 3D Holes` placement on `C39–C44`, HV `40.0V` output, and clean screenshots `v3_ap07_overview.png`, `v3_beee02_fab.png`, `v3_beee02_breadboard.png`).

---

## [0.8.1] - 2026-12-13 07:03 IST (Phase 2 Polish — Obstacle-Aware 3D Wire Routing, Per-Experiment Stage Organization & Universal Parts Builder)
### Added / Changed
- **Obstacle-Aware 3D Cable Routing (`apps/web/src/scene/wireRouter.ts`, `WireHarness3D.ts`, `instruments3d.ts`, `OpticalBench.ts`):**
  - Eliminated wire-through-chassis clipping (reported via live inspection photo) by moving both `OPTICS:PD_ANODE` and `OPTICS:PD_CATHODE` posts to the front `+Z` face of the photodiode carriage, adding normal-aligned banana stems (`s0`/`s1`), front-corridor obstacle `Box3` avoidance, direct breadboard-to-instrument catenary arcs, and a multi-pass floor-undershoot guard (`y >= 0.055`).
  - Added automated 3D geometry test suite (`apps/web/tests/wireRouter.test.ts`, `npm test`) verifying `0` obstacle hits and `minY >= 0.04` across `AP-07`, plus `KNOWN-BAD-RED` catching naive Bezier intersections through `PHY 8240D`.
- **Per-Experiment Organized Bench & Dynamic Presets (`BenchViewport.tsx`, `SceneController.ts`, `OpticalBench.ts`, `BreadboardBench.ts`):**
  - Hid inactive rigs per workspace (`Optical Bench` hides breadboard & preset; `Breadboard Labs` hide optical rail/lens tray & preset) and arranged active equipment in an ergonomic semi-circle.
- **Universal Custom Component Builder & Reorganized UI (`apps/web/src/lab/PartsTray.tsx`, `labStore.tsx`, `SchematicSync.tsx`, `App.tsx`, `PhysitechPHY8240D.tsx`):**
  - Enabled free component building (`Resistor` with E12 quick chips + custom Ω, `Capacitor`, `Inductor`, `PN Diode`, `Zener Diode`, `NPN BJT`, `NMOSFET`, `Switch`) via both **Click 3D Holes** and auto-advancing quick slots across ALL breadboard practicals + Freestyle, with live 3D EIA bands / package meshes, interactive 3D switch toggling, live part inspector/editor, and auto-fit `ELK` SVG viewBox with non-overlapping footer.
  - Separated right-hand UI cleanly into `Controls`, `Parts/Wires`, and `Data & Plot`, collapsing unused `CH2` panel cleanly via `+ Expand CH2` on single-supply labs.
### Verification (`post-final-edit`)
- `npm test`: `20/20` `@techne/engine` tests (`640ms`) + `2/2` `@techne/web` `wireRouter.test.ts` checks (`6ms`) passed.
- `npm run typecheck`, `npm run build` (`9.27s`), `npm run build:offline` (`2,986.83 kB` in `9.36s`), and `npm run verify:e2e` passed (`0` console/page errors; confirmed custom capacitor/switch/resistor-edit inside `BEEE-02`, 3D placing HUD prompt, and clean optical bench framing).
- Visually inspected `v2_ap07_optics.png`, `v2_ap07_overview.png`, `v2_beee02_parts.png`, `v2_beee04_mpt.png` via `read_file`.

---

## [0.8.0] - 2026-12-12 22:59 IST (Brick 08 & Phase 2 Complete — AP-07 Photodiode Optical Bench Showcase, 4 BEEE Flagship Labs & Verifier Hardening)
### Added / Changed
- **3D Interactive Optical Bench (`apps/web/src/benches/OpticalBench.ts`, `BenchViewport.tsx`):**
  - Built brushed aluminum millimeter optical rail with toggleable light source housing, live intensity (`2–30 mW/cm²`), slidable photodiode carriage (`8–35 cm` inverse-square falloff), and dual volumetric beam cones tinted by active wavelength filter.
  - Added 7 physically removable & swappable color filter lenses (`405 nm` Violet, `470 nm` Blue, `525 nm` Green, `590 nm` Yellow, `635 nm` Red, `850 nm` IR, plus opaque `Dark Cap`): inserting any lens removes it from the slotted spare lens tray and seats it inside the optical path, while clicking the mounted lens removes it for broadband illumination.
  - Wired `OPTICS:PD_ANODE` and `OPTICS:PD_CATHODE` 3D binding posts directly into `PHY 8240D` & `DMM`.
- **Modular Practical Package (`packages/benches` & `apps/web/src/data/experiments.ts`):**
  - Extracted `@techne/benches` (`AP_07_PHOTODIODE`, `BEEE_02_SUPERPOSITION`, `BEEE_03_THEVENIN`, `BEEE_04_NORTON_MPT`, `BEEE_09_ZENER`) linked with verified links from `data/practicals_catalog.json`.
  - Tightened visual polish from screenshot review: non-overlapping lens rack spacing, spaced schematic coordinates on `BEEE-03`/`BEEE-04`, single-line viewport HUD hints, and balanced `optics`/`overview` camera presets.
- **Unified Hardened E2E Test Suite (`tests/e2e_showcase.mjs`, `npm run verify:e2e`):**
  - Integrated independent `pro` Verifier (`85277db8`) audit feedback: verified unit-checked `AP-07` `470 -> 635 -> 850 nm` & `Dark Cap` (`0.07 µA`), inverse-square `30 cm` drop (`39.84 µA`), `PHY 8240D` `1 -> 3 -> 5 V` sweep, `BEEE-02` `I_both == I_ch1 + I_ch2` (`3.86` vs `3.14 + 0.71 mA`) + pull-wire `0.00 mA`, `BEEE-03` loaded/unloaded $V_{th}$ (`2.54 -> 5.00 V`) + parallel-ammeter rejection, `BEEE-04` MPT curve peak (`[10.00, 12.86, 13.43, 12.91, 11.18] mW` peaking at `680 Ω`), `BEEE-09` sub-knee (`1.50 V` @ `2 V`) vs breakdown (`5.12 V` @ `9 V`), and `Freestyle` `ELK` + `10A` fuse trip.
### Verification
- `npm test`: `3` files, `20/20` Vitest tests passed (`781ms`).
- `npm run typecheck`: `0` errors across `@techne/engine`, `@techne/benches`, `@techne/web`.
- `npm run build` (`9.13s`) & `npm run build:offline` (`dist-offline/index.html` `2,965.66 kB` in `11.31s`): clean exit `0`.
- `npm run verify:docs`: `DOC PARITY OK`.
- `npm run verify:e2e`: passed across all 5 flagship labs + Freestyle with `0` console/page errors.
- Independent `pro` Verifier (`85277db8`) caught both planted false claims (`15 A` fuse / aluminum 400-hole board) and prompted non-vacuous E2E assertions (logged in `I:\Career\IMPROVS.md` `LOG-03`).

---

## [0.7.0] - 2026-12-12 22:54 IST (Brick 07 Complete — 3D 830-Hole Breadboard, Bidirectional 2D Schematic & Observation Deck)
### Added / Changed
- **3D 830-Tie-Point Breadboard Twin (`apps/web/src/benches/BreadboardBench.ts`, `BenchViewport.tsx`):**
  - Rendered 63×10 matrix holes (`A1..J63`) + 4 power buses (`TOP+/TOP-/BOT+/BOT-:1..50`) aligned 1:1 with `@techne/engine`'s `resolveBreadboardStrip()`.
  - Built $O(1)$ board-plane snap raycasting highlighting full 5-hole conductive strips / 50-pin power buses (`hoverGlowInstances`) on hover.
  - Added raised 3D Cubic-Bézier insulated jumper cables (`TubeGeometry`) wired directly from breadboard holes to `PHY 8240D` and `DMM` sockets (supporting click-to-wire, drag-to-wire, and 1-click cable pull/removal), plus 3D EIA 4-band resistors, cathode-banded Zeners/diodes, and TO-92 BJTs.
- **Bidirectional Hybrid 2D SVG Schematic (`apps/web/src/schematic/SchematicSync.tsx`):**
  - Live copper traces derived strictly from solved `NetId` connectivity so pulling any wire breaks the 2D schematic trace immediately.
  - Combines declarative coordinates for flagship Guided/Assisted labs (`AP-07`, `BEEE-02/03/04/09`) with dynamic `elkjs/lib/elk.bundled.js` layered orthogonal auto-routing for Freestyle circuits, synchronized 2D ↔ 3D hover highlight, live node voltages, and branch currents.
- **Observation Deck, Modes & Guardrails (`apps/web/src/lab/ObservationDeck.tsx`):**
  - Added Guided step checklist validator, explicit Parallel-Ammeter rejection guard (`DC_UA`/`DC_MA`/`DC_10A` across live supply rail), Freestyle part placer, variable load `R_L` slider + `Pull R_L (Voc/Isc)` toggle, live auto-scaled SVG curve plotter, and tabular Observation Table.
### Verification
- `npm run typecheck` and `npm run build` (`vite build` in `9.26s`) exited `0`.
- Playwright interactive browser suite (`verify_brick07.mjs`) passed with `0` console/page errors:
  - `BEEE-02` Superposition read `3.86 mA`; hovering `sch-comp-R1` synced 3D `R1` hover; pulling wire `w-b02-5` dropped DMM to `0.00 mA` and reduced schematic traces `7 -> 6` (`KNOWN-BAD-RED` stale curve check).
  - `BEEE-09` Zener regulated to `5.12 V` (and `5.17 V` unloaded after `Pull RL`), plotting 2 points cleanly.
  - Guided mode rejected parallel `DC_MA` ammeter across `CH1` via explicit `parallel-ammeter-warning`.
  - Freestyle placed new `R3 1000Ω` (`B30 -> B38`) on 3D breadboard and generated clean `ELK Orthogonal Layout`.

---

## [0.6.0] - 2026-12-12 22:50 IST (Brick 06 Complete — Interactive Physitech PHY 8240D Dual RPS & DMM Hardware Twins)
### Added / Changed
- **Tactile Instrument Panel & Rotary Knob Twins (`apps/web/src/instruments/`):**
  - Built `RotaryKnob.tsx` (vertical-drag, mouse-wheel, and keyboard arrow-stepped knurled rotary dials) matching dark grey `COARSE` (`1 V`), cream `FINE` (`0.05 V`), and `CURRENT LIMIT` (`0.05–1.50 A`) knobs.
  - Built `PhysitechPHY8240D.tsx`: dual independent `CH1`/`CH2` channels with green 7-segment LED screens, `VOLTS / AMPS` and `INT / EXT` switches, `POWER` toggle, `CC LIMIT` foldback badge, latched `FUSE BLOWN` + `Reset Fuse` cap, and clickable `-` / `+` binding posts.
  - Built `DigitalMultimeter.tsx`: LCD readout, rotary range buttons (`OFF`, `V⎓`, `V~`, `μA`, `mA`, `10A`, `Ω`, `->|`), `VΩmA` / `10A` socket switcher with wire-migration & mismatch warning, and latched `Reset Fuse` cap.
- **3D Hardware Mesh Twins (`apps/web/src/scene/instruments3d.ts`, `BenchViewport.tsx`):**
  - Built full 3D `PHY 8240D` enclosure with pixel-aligned silkscreen faceplate, dynamic 7-segment `CanvasTexture` displays, glowing `FUSE BLOWN` jewel lamp, rotatable 3D knobs, metallic toggle switches, and banana post terminal anchors.
  - Built 3D yellow-holstered `DigitalMultimeter` with live LCD `CanvasTexture`, rotating mode dial, and `10A`/`VΩmA`/`COM` sockets.
  - Added full 3D raycast interaction (`BenchViewport.tsx`): drag 3D knobs directly, flip switches/DMM dial on the bench, or click binding posts to wire circuits.
### Verification
- `npm run typecheck` and `npm run build` (`vite build` in `2.23s`) exited `0`.
- Playwright interactive browser suite (`verify_brick06.mjs`) passed with `0` console/page errors: knob drag (`03.0V` -> `09.3V`), `VOLTS/AMPS` toggle (`0.00A`), shorting `CH1+` to `CH1-` (`CC LIMIT` + `00.0V`), `KNOWN-BAD-RED` DMM `10A` across live `CH1` tripping `FUSE BLOWN`/`FUSE` (never returning fake `5.00 V`), and `Reset Fuse` recovery.
- Visually inspected `brick06_psu.png` & `brick06_bench.png`: confirmed faceplate silkscreen alignment across `CH1`/`CH2` and adjusted `overview` camera framing (`[-0.05, 10.6, 15.2]`) so left/right instruments fit without cropping.

---

## [0.5.0] - 2026-12-12 22:46 IST (Brick 05 Complete — Workbench Shell, Typed Three.js Scene & Live Engine Binding)
### Added / Changed
- **Workbench Application Shell (`apps/web`):**
  - Built `@techne/web` with React `19.1`, Vite `6.4.6` (supporting optional `--mode offline` single-file HTML bundle via `vite-plugin-singlefile`), TypeScript `5.8`, and local IBM Plex Sans/Mono fonts (`lab.css`, `index.html`, `main.tsx`).
  - Built offline studio PMREM lighting + ESD bench mat texture (`apps/web/src/scene/env.ts`), typed Three.js `SceneController` (`overview`, `breadboard`, `psu`, `optics`, `dmm` camera presets + orbit/pan/zoom + `InteractivePickHandler` raycasting), and `BenchViewport.tsx`.
  - Wired reactive `LabProvider` (`apps/web/src/store/labStore.tsx`) directly to `@techne/engine` (`createDefaultBenchRegistry`, `compileBreadboardNetlist`, `solveNonlinearDC`, `areTopologiesEquivalent`) and `data/practicals_catalog.json` (`apps/web/src/data/experiments.ts`) covering `AP-07`, `BEEE-02`, `BEEE-03`, `BEEE-04`, `BEEE-09`, and `FREESTYLE`.
  - Started live Vite dev server on `http://127.0.0.1:5173/`.
### Verification
- `npm run typecheck` and `npm run build` (`vite build` in `2.22s`) exited `0`.
- Playwright headless Edge (`msedge --enable-webgl`) verified `1440×900` & `1024×768` responsive layout (`scrollWidth: 1024 === clientWidth: 1024`), `0` console/page errors, WebGL `<canvas>` active (`818×818`), and real MNA updates on `AP-07` lens toggles (`159.18 uA` Blue -> `299.94 uA` Red -> `0.07 uA` Dark Cap).

---

## [0.4.0] - 2026-12-12 22:22 IST (Brick 04 & Phase 1 Complete — Unified Nonlinear NR, Transient Solver & Pro Verifier Hardening)
### Added / Changed
- **Semiconductor Physics & Damped NR / Transient Solver (`packages/engine/src/circuit/devices.ts`, `solver_core.ts`, `nonlinear.ts`, `transient.ts`, `index.ts`):**
  - Implemented continuous PN diode, Zener diode with internal $R_Z$ breakdown node, Silicon PIN Photodiode (`350–1120 nm` + `dark` spectral responsivity $R(\lambda)$), Ebers-Moll NPN BJT (exact $I_B + I_C = I_E$), and Shichman-Hodges NMOS (`devices.ts`).
  - Built `solveNonlinearDC()` (`pnjlim` / `limitZenerVoltage`, MOSFET damped step limiting, 6-step source-stepping homotopy) and Backward-Euler `solveTransient()` (`transient.ts`) reproducing authentic CE BJT CRO clipping without `Math.clamp`.
  - Generated independent `scipy.optimize.root` reference fixtures via `scripts/generate_golden_fixtures.py` into `packages/engine/fixtures/spice_golden/golden_circuits.json`.
- **Resolved All 6 Independent `pro` Verifier (`7955c677`) Catches:**
  1. Fixed inverted-$V_{DS}$ NMOS chain-rule Jacobian (`signedGds = gm + gds` in `devices.ts`) + added source-follower inverted-$V_{DS}$ test (`-2.6927 mA`).
  2. Added `CC -> CV` quadrant check + bounce latch (`ccLatched`) preventing 12-pass oscillation on externally back-driven `PHY 8240D` channels.
  3. Eliminated `mna_dc.ts` / `nonlinear.ts` duplication by consolidating into `solver_core.ts`; strictly rejected `<= 0`/`NaN` component parameters and rejected nonlinear parts inside linear `solveDC()` with `converged: false`.
  4. Distinguished open-probe `OHMS` (`Infinity` OL, zero false live-voltage warnings) from powered-island `DMM_OVERLOAD_RISK`.
  5. Added finite `dtS`/`durationS` (`transient.ts`) and `shuntResistanceOhms > 0` (`solver_core.ts`) guards, and ignored `OFF` DMM / open switches in `pinCountPerNet` (`breadboard.ts`) so `DANGLING_PIN` is never masked.
  6. Updated `types.ts` current-source polarity docstring, `ROADMAP.md` RC Backward-Euler tolerance (`< 0.03 V`), and `README.md` (`20/20 Vitest checks across 3 suites`).

### Verified (Post-Final-Edit Observed Outputs)
- `npm run typecheck` (`tsc --noEmit`) -> `exit 0` (`0` DOM/Node imports inside `packages/engine/src/`).
- `npm test` (`vitest run`) -> `20 passed (20)` across 3 suites in `608ms` (`breadboard.test.ts` 6, `mna_dc.test.ts` 9, `nonlinear.test.ts` 5).
- Independent `pro` Verifier (`7955c677`) scored `3/3` planted false claims `FAIL` and `3/3` clean claims `PASS`.
### Next Brick to Execute
- **`Brick 05` (`Phase 2`):** Core Vite + React 19 + Tailwind + typed `Three.js` 3D lab workbench shell (`apps/web`).

---

## [0.3.0] - 2026-12-12 22:13 IST (Brick 03 Complete — DC MNA Solver, Island Referencing & Abuse Guards)
### Added / Changed
- **Shared MNA Linear System (`packages/engine/src/circuit/linear_system.ts`):** Built reusable `DenseMatrixSystem` with partial-pivoted Gaussian elimination (`solve()`) and conductance, current-source, and voltage-source stamps.
- **DC MNA Solver (`packages/engine/src/circuit/mna_dc.ts`, `packages/engine/src/index.ts`):**
  - Implemented `discoverGalvanicIslands()` (floating `PHY 8240D` channels solve cleanly relative to each isolated island's reference node without requiring an artificial earth ground), `detectIdealVoltageLoops()`, and `solveDC()`.
  - Modeled `PHY 8240D` Constant-Current (`CC`) foldback & `FUSE_BLOWN` trips, plus finite-impedance DMM probes (`10 MΩ` V, `100 Ω` `µA`, `1 Ω` `mA`, `0.05 Ω` `10A`, compensated `1 mA` `OHMS`/`DIODE`) with automatic `VOmA`/`10A` fuse protection and live-circuit warning.
  - Conservation catch during testing: KCL + Tellegen assertion caught a passive-sign inversion on voltage-source power & `addKcl` during the first run; fixed cleanly (`p = -(dv * iOut)`, `addKcl(pos, -iOut)`).
- **Verification Suite (`packages/engine/tests/mna_dc.test.ts`):** Added 8 `PASS` + `KNOWN-BAD-RED` tests verifying 3-mesh bridge analytical parity, KCL/Tellegen `< 1e-9`, BEEE-02 Superposition, BEEE-03/04 Thevenin & Maximum Power Transfer, dual floating islands, `µA`/Ohmmeter readings, open-jumper `0 A`, dead-short `CC` foldback, `10A` DMM fuse blow, conflicting ideal sources, and power-sign sabotage.

### Verified (Post-Final-Edit Observed Outputs)
- `npm run typecheck` (`tsc --noEmit`) -> `exit 0`.
- `npm test` (`vitest run`) -> `14 passed (14)` in `543ms` (`6` breadboard + `8` MNA DC tests).
### Next Brick to Execute
- **`Brick 04` (`Phase 1`):** Damped Newton-Raphson nonlinear DC (`Zener`, `Photodiode`, `BJT`, `MOSFET`), Backward-Euler/Trapezoidal transient solver (`transient.ts`), and checked-in golden fixtures.

---

## [0.2.0] - 2026-12-12 22:10 IST (Brick 02 Complete — npm Workspaces, BreadboardGraph Compiler & TerminalRegistry)
### Added / Changed
- **Monorepo Workspace & Pure Headless Engine (`package.json`, `tsconfig.base.json`, `packages/engine/`):** Configured `npm workspaces` (`packages/*`, `apps/*`), TypeScript `5.8.2` strict mode (`0` DOM/Node imports inside `src/`), and Vitest `3.2.7`.
- **Canonical Circuit Types & Breadboard Compiler (`packages/engine/src/circuit/types.ts`, `packages/engine/src/circuit/breadboard.ts`, `packages/engine/src/index.ts`):**
  - Implemented `TerminalRegistry` + `createDefaultBenchRegistry()` registering `PHY8240D` CH1/CH2, `DMM` (`COM/VOmA/10A`), and `OPTICS` photodiode terminals.
  - Implemented 830-tie-point `resolveBreadboardStrip()` (`A–E | F–J` × `63` cols + optional `splitRails`), Union-Find `compileBreadboardNetlist()` with `SHORTED_COMPONENT`, `SUPPLY_RAIL_SHORT`, `DANGLING_PIN`, `DMM_SOCKET_MODE_MISMATCH`, and `EMPTY_CIRCUIT` diagnostics, plus `areTopologiesEquivalent()` polarity-aware graph isomorphism matcher.
- **Test Suite (`packages/engine/tests/breadboard.test.ts`):** Added 6 unit/known-bad tests covering shifted/mirrored circuit matching, 1-column open-loop breakage, reversed Zener polarity rejection, vertical-strip shorts, supply rail shorts, DMM socket mismatches, split rail bridging, and empty-circuit guards.

### Verified (Post-Final-Edit Observed Outputs)
- `npm run typecheck` (`tsc --noEmit` in `@techne/engine`) -> `exit 0`.
- `npm test` (`vitest run`) -> `6 passed (6)` in `470ms` (`tests/breadboard.test.ts`).
### Next Brick to Execute
- **`Brick 03` (`Phase 1`):** DC MNA solver (`mna_dc.ts`) with galvanic island auto-referencing, finite DMM shunts, and `PHY 8240D` `CC` foldback / `FUSE_BLOWN` abuse handling.

---

## [0.1.0] - 2026-12-12 22:06 IST (Brick 01 Complete — 34-Practical Live-Verified Video Index & Four-Token Verifier)
### Added / Changed
- **Canonical Practicals Catalog (`data/practicals_catalog.json`) & Auto-Rendered Doc (`docs/LAB_VIDEOS.md`):** Cataloged all `34` practicals (`11` BEEE `FEL102`, `11` Applied Physics `FEL1011`, `9` AMRD `FEL104` manual + `3` syllabus extensions) with verbatim manual titles, target bench mapping (`breadboard`, `ac_machines`, `optics`, `sensors`, `mechanics`), apparatus specs, and apparatus-focused YouTube demonstration links (including `BEEE-04` companion Norton's Theorem demo `jym3HnLEN1U` -> `35` verified URLs total).
- **Four-Token Verification & Parity Tooling (`scripts/verify_videos.mjs`, `scripts/render_videos_doc.mjs`, `scripts/search_yt.mjs`):**
  - `verify_videos.mjs` checks live YouTube `oEmbed`, Innertube player JSON (`lengthSeconds`, `shortDescription`, non-`ERROR`), `i.ytimg.com` thumbnail `HEAD`, exact title/channel parity, duration parity, and live topic keyword hits (`--self-test` proves `1 PASS, 4 KNOWN-BAD-RED, 0 KNOWN-BAD-GREEN` across dead IDs, title/topic mismatch, duration drift, and empty catalog).
  - `render_videos_doc.mjs` builds `docs/LAB_VIDEOS.md` directly from `data/practicals_catalog.json` (`--check` fails non-zero on drift; `--self-test` verifies tampered diff detection).
- **Updated Docs (`README.md`, `ROADMAP.md`):** Separated shipped `Phase 0` deliverables from planned `Bricks 02–20` target architecture after independent Verifier review (`README.md`), updated secondary duration rendering (`docs/LAB_VIDEOS.md`), and marked `Brick 01` `🟢`.

### Verified (Post-Final-Edit Observed Outputs)
- `node scripts/render_videos_doc.mjs --self-test` -> `DOC RENDER SELF-TEST OK: PASS on match, KNOWN-BAD-RED on tampered diff` (`exit 0`).
- `node scripts/render_videos_doc.mjs --check` -> `DOC PARITY OK: docs/LAB_VIDEOS.md matches data/practicals_catalog.json byte-for-byte` (`exit 0`).
- `node scripts/verify_videos.mjs --self-test` -> `SELF-TEST OK: 1 PASS, 4 KNOWN-BAD-RED, 0 KNOWN-BAD-GREEN` (`exit 0`).
- `node scripts/verify_videos.mjs --catalog data/practicals_catalog.json` -> `Summary: 34/34 verified (0 failed)` (`exit 0`, including `BEEE-04` secondary video).
- Independent read-only Verifier (`bf7b8a82`): scored `3/3` planted false claims `FAIL` and `3/3` true claims `PASS`.
### Next Brick to Execute
- **`Brick 02` (`Phase 1`):** `npm workspaces` setup, Vitest harness, `BreadboardGraph` Union-Find compiler, and `TerminalRegistry`.

---

## [0.0.3] - 2026-12-12 21:58 IST (Brick 00B Complete — `Techne` Naming, AMRD Manual Lock & GitHub Repo Creation)
### Added / Changed
- **Selected Greek Name & Renamed Project:** Locked project name **`Techne`** (*τέχνη*) and renamed project home from `I:\Career\open-virtual-lab` to `I:\Career\techne` (`b591d79` preserved cleanly, `git fsck --full` verified).
- **AMRD Manual Index Reconciled (`reference_assets/amrd_manual_index.jpg`):** Replaced tentative syllabus-only AMRD list with the exact 9 manual experiments (`AMRD-01..09`: Resolved Parts, Polygon Law, Non-Concurrent Equilibrium, Lami's Theorem, Bell Crank Lever, Jib Crane Member Forces, Beam Support Reactions, Coefficient of Friction, Coefficient of Restitution) plus 3 `FEL104` syllabus extensions (`AMRD-10..12`: D-H Kinematics + Resultant/Support Reaction visualizers), totaling **34 practicals (`11 BEEE + 11 AP + 12 AMRD`)**.
- **Started `Brick 01` (`Phase 0`):** Prepared verified YouTube practical catalog + Four-Token verification script harness.

### Verified
- `I:\Career\techne\reference_assets\` holds 4 verified unique images (`amrd_manual_index.jpg`, `ap_manual_index.jpg`, `beee_manual_index.jpg`, `physitech_phy8240d_rps.jpg`), all strictly gitignored.
- Public GitHub repository `Nomad1331/techne` created and initial commits pushed.

---

## [0.0.2] - 2026-12-12 21:48 IST (Blind Critic Turn 2 Resolution & Initial Local Git Commit)
### Added / Changed
- **Resolved all 8 Blind `pro` Critic Objections (`PROJECT_CONTEXT.md`, `ROADMAP.md`):**
  1. Aligned Pre-ESE Freeze (`Dec 16 – Jan 6`) strictly around `Phase 0` + optional headless `Phase 1 (Bricks 02–04)`; moved Complex AC Phasor MNA (`Brick 09`) into post-ESE `Phase 3` right before RLC/3-Phase/Transformer labs.
  2. Added **Backward-Euler/Trapezoidal + NR transient stepping** (`Brick 04`) so `BEEE-10` CRO waveform clipping emerges physically without `Math.clamp`.
  3. Added DMM **`µA` range (`100 Ω` shunt)** (`PROJECT_CONTEXT.md`, `Brick 03`, `Brick 06`, `Brick 08`) for `AP-07` Photodiode and `AP-09` Photocell micro-currents.
  4. Updated `mna_dc.ts` (`Brick 03`) to auto-assign one reference node per isolated galvanic island (modeling floating `PHY 8240D` channels accurately) and test `KNOWN-BAD-RED` on open return paths instead of missing earth ground.
  5. Added shared `TerminalRegistry` (`Brick 02`) binding `PHY 8240D`, `DMM`, and `OpticalBench` leads into `BreadboardGraph`.
  6. Specified hybrid schematic sync (`Brick 07`): declarative node coordinates for Guided/Assisted modes + deterministic `elkjs` orthogonal fallback for Freestyle netlists.
  7. Added explicit shunt core-loss branch ($R_c \parallel jX_m$) for `BEEE-07` Transformer OC test + 3-phase multi-wire + $I_N=0$ assertions (`Brick 09`).
  8. Specified `npm workspaces` (`Brick 02`), checked-in golden fixture wording (`Brick 04`), and `BEEE-11*` cross-check bench clarity.

### Verified
- Local standalone git repository initialized (`main`) with `.gitignore` isolating `reference_assets/`.

---

## [0.0.1] - 2026-12-12 21:46 IST (Project Bootstrap, Hardware/Manual Capture & Blind Critic Audit)
### Added / Changed
- **Standalone Project Scaffold (`I:\Career\open-virtual-lab\`):** Created `LICENSE` (MIT), `.gitignore` (explicitly ignoring `reference_assets/`, `.env`, `node_modules/`, `dist/`), `PROJECT_CONTEXT.md`, `ROADMAP.md`, and `CHANGELOG.md`.
- **Reference Photos Archived Locally (`reference_assets/` — gitignored):**
  - `physitech_phy8240d_rps.jpg`: Captured exact `Physitech PHY 8240D` Dual DC Regulated Power Supply hardware controls (`0–30V` dual channels, green 7-segment LEDs, `VOLTS/AMPS` and `INT/EXT` toggles, `VOLTAGE COARSE`/`FINE` and `CURRENT LIMIT` knobs, `FUSE BLOWN` indicator, `-`/`+` binding posts).
  - `beee_manual_index.jpg`: Captured all 11 BEEE (`FEL102`) practicals verbatim.
  - `ap_manual_index.jpg`: Captured all 11 Applied Physics (`FEL1011`) practicals verbatim (including the priority `AP-07` Photodiode I-V experiment).
- **Syllabus Cross-Reference:** Verified `FEL1011`, `FEL102`, and `FEL104` (10 AMRD practicals) against `I:\Career\fe_syllabus_2024_25.pdf` and `I:\Career\syllabus\EXTC_FE_SE_Autonomous_R2024.pdf` via read-only subagent while keeping `I:\Career\notes\` untouched.
- **Blind Architecture Critic (`3e57c6db`, `pro`):** Audited the raw brief independently before plan drafting; incorporated the **5 Declarative Benches** pattern, headless MNA/AC/NR solver isolation, `BreadboardGraph` Union-Find netlist sync, `PHY 8240D` CC/fuse modeling, and strict ESE schedule framing (`Dec 28 – Jan 6`).

### Open Gaps / Pending Human Input (`Brick 00B`)
- **Missing AMRD Manual Index Photo:** `beee_manual_index` was uploaded twice in place of AMRD; `AMRD-01..10` currently reflect `EXTC_FE_SE_Autonomous_R2024.pdf` (`FEL104`) and await confirmation against Talha's AMRD manual photo.
- **Final Greek Repo Name & Public GitHub Repo Creation:** Holding `gh repo create` until Talha selects the Greek name (`Tekhne`, `Pharos`, `Organon`, `Daedalus`, or `open-virtual-lab`) and approves public creation.

### Verified
- `I:\Career\open-virtual-lab\reference_assets\` contains 3 unique JPEGs (`87,834` / `93,373` / `113,790` bytes).
- GitHub repo availability checked for candidate names (`open-virtual-lab`, `tekhne`, `tekhne-lab`, `pharos-lab`, `organon-lab`, `daedalus-lab` all `AVAILABLE` under `Nomad1331`).
- Pending: Second-pass critic inspection of `PROJECT_CONTEXT.md` + `ROADMAP.md` (`Brick 00` gate) and `git init`.
