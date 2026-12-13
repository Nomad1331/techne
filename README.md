# Techne (`τέχνη`)

**Open-source 3D interactive engineering laboratory built around physics and circuit solvers synchronized live with a 2D paper schematic twin.**

[![CI & GitHub Pages](https://github.com/Nomad1331/techne/actions/workflows/ci.yml/badge.svg)](https://github.com/Nomad1331/techne/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Existing virtual labs often behave like fixed animations where you press *Go* and read off a canned curve. **Techne** (*τέχνη* — Classical Greek for practical craft) lets students wire an 830-tie-point breadboard, turn coarse/fine power supply knobs, swap optical filter lenses by wavelength, adjust microscope/spectrometer carriages, and probe mechanical or robotic rigs while the synchronized 2D schematic and instrument displays recompute live from differential, nodal, wave, solid-state, and kinematic equations.

---

## Showcase Across Disciplines

| Optical & Semiconductor Bench (`AP-07` Photodiode) | Breadboard, Color Decoder & DMM (`BEEE-01`) |
| :---: | :---: |
| ![AP-07 Photodiode Bench](docs/screenshots/ap07_photodiode.png) | ![BEEE-01 Breadboard](docs/screenshots/beee01_breadboard.png) |
| **DC Shunt Machine Cutaway & Field Runaway (`BEEE-08`)** | **Hardware-Faithful LEAI-50 Planck Photocell (`AP-09`)** |
| ![BEEE-08 DC Shunt Machine](docs/screenshots/beee08_dc_machine.png) | ![AP-09 Planck Photocell](docs/screenshots/ap09_planck_photocell.png) |
| **TEM Column Optics & SAED Diffraction (`AP-11`)** | **6-DOF PUMA D-H Robot Arm & IK Workspace (`AMRD-10`)** |
| ![AP-11 TEM SAED](docs/screenshots/ap11_tem_saed.png) | ![AMRD-10 Robot D-H Arm](docs/screenshots/amrd10_robot_dh.png) |

---

## Curriculum Coverage (`34` Practicals + `Freestyle`)

All `34` syllabus practicals indexed in [`data/practicals_catalog.json`](data/practicals_catalog.json) (paired with `35` reference video demonstrations documented in [`docs/LAB_VIDEOS.md`](docs/LAB_VIDEOS.md)) run inside the workbench alongside an open `FREESTYLE` prototyping mode (`35` total selectable bench modes):

### 1. Basic Electrical & Electronics Engineering — `BEEE` (`11` Practicals)
* **`BEEE-01`–`04`:** Lab safety & 4-band EIA resistor color decoder check, Superposition theorem, Thevenin equivalent (`Voc`, `Rth`, `IL`), and Norton / Maximum Power Transfer theorem via breadboard MNA solver.
* **`BEEE-05`–`07`:** Series RLC resonance & phasor response (`ac_rlc`), Three-phase Star/Delta load & neutral-open fault balance (`three_phase`), and Single-phase Transformer OC/SC/Load efficiency bench (`transformer`).
* **`BEEE-08`–`11*`:** DC shunt motor/generator cutaway with zero-field runaway hazard (`dc_machine`), Zener diode reverse breakdown regulation, Common-Emitter BJT class-A amplifier / oscilloscope clipping check, and bridge solver cross-verification.

### 2. Applied Physics — `AP` (`11` Practicals)
* **`AP-01`, `AP-03`, `AP-04`, `AP-10`:** Wedge-shaped thin-film wire thickness (`micrometer` vernier check), laser diffraction grating (`m * lambda = d * sin theta`), optical fiber numerical aperture (`NA`), and Newton's rings lens curvature across selectable liquid media.
* **`AP-02`, `AP-05`, `AP-06`:** Callendar–Van Dusen Pt100 RTD bridge with 2-wire lead error fault, germanium/InAs Hall effect carrier density & polarity reversal, and ultrasonic speed-of-sound echo distance meter.
* **`AP-07`, `AP-09`:** Wavelength-filtered photodiode `I-V` bench (`PHY 8240D` + DMM + removable lenses) and LEAI-50 / PC-101 Planck's constant apparatus with selectable current multipliers (`x1` down to `x0.001`), drawtube filter caps, and linear regression for `h`.
* **`AP-08`, `AP-11`:** Scanning Electron Microscope (`SE`/`BSE` working-distance defocus & resolution) and Transmission Electron Microscope (`Bright-Field` vs `SAED` diffraction rings at calibrated camera lengths `L`).

### 3. Applied Mechanics, Robotics & Design — `AMRD` (`12` Practicals)
* **`AMRD-01`–`06`:** Circular 360-degree coplanar concurrent force table, vertical polygon law board, non-concurrent moment bar, Lami ring table with half-plane check, Bell crank lever moments, and Jib crane boom/tie axial equilibrium.
* **`AMRD-07`–`09`:** Simply-supported and fixed cantilever beams under point loads, UDL, UVL, and applied couples (`V(x)` SFD & `M(x)` BMD), crankable Coulomb friction inclined plane with pulley pan (`STATIC` / `SLIPPING`), and elastic restitution drop / 1D collision track.
* **`AMRD-10`–`12`:** 6-configuration articulated robot workspace (`planar_2r`, `planar_3r`, `articulated_3r`, `scara_rrpr`, `stanford_6dof`, `puma_6r`) with editable D-H parameters, live `(X_i, Y_i, Z_i)` joint triads, and Levenberg-Marquardt IK, plus expression-evaluated C/Math sandboxes verifying student vector & beam formulas against `@techne/engine`.

---

## Core Architecture & Features

* **Headless Solver Kernel (`packages/engine`):** Pure TypeScript solvers with zero DOM dependencies — 830-hole breadboard Union-Find netlist compiler, DC MNA & damped Newton-Raphson nonlinear semiconductor solver, Backward-Euler transient stepper, complex AC/3-phase phasor linear system, solid-state optics/EM models, beam/statics equilibrium, and D-H forward/inverse kinematics.
* **Three Modes per Lab:** Switch between **Guided** (topology-checked step hints regardless of physical hole column choices), **Assisted** (pre-wired rig ready for parameter exploration), and **Freestyle** (open 830-hole prototyping workbench with searchable `+ Add Part` component bubble).
* **Hardware Instruments & Fault Protection:** Dual-channel **Physitech `PHY 8240D`** power supply (`0–30 V` standard / `0–250 V` HV unlock, `CC` foldback, fused outputs), range-selectable **Bench DMM** (`V=`, `V~`, `µA`, `mA`, `10A`, `Ω`, diode/continuity, wrong-socket `DMM_SOCKET_MODE_MISMATCH` alerts & overcurrent fuse trips), Function Generator, and Dual-Channel CRO (`BEEE-05` includes an AC phasor RMS bench ammeter).
* **Faculty Presenter, Export & Community Schema (`Brick 19`):**
  * **Import / Export JSON (`schemaVersion: "1.0"`):** Load or export custom practicals validated by [`validateCommunityPreset`](packages/benches/src/schema.ts) ([`CONTRIBUTING_EXPERIMENTS.md`](docs/CONTRIBUTING_EXPERIMENTS.md)), or share directly via `#preset=` URL fragments.
  * **Observation Tools:** Record trials into SVG plots, export CSV sheets with spreadsheet-formula neutralization, or trigger **Print Sheet** (`@media print` A4 college lab journal layout).
  * **Presenter Mode:** Expands the 3D viewport and enlarges meter readouts for classroom projector demonstrations.
  * **Single-File Offline Build (`dist-offline/index.html`):** Built via `vite-plugin-singlefile` for zero-internet classroom or lab use (verified `0` external HTTP/HTTPS requests over `file:///`).

---

## Quickstart

Requires **Node.js 20+** (CI specifies Node `22` in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)) and npm workspaces:

```bash
git clone https://github.com/Nomad1331/techne.git
cd techne
npm install
npm run dev
```

Open `http://127.0.0.1:5173/` in any WebGL-capable browser.

### Building an Air-Gapped Single HTML File (No Internet Required)

```bash
npm run build:offline
```

Open the generated `apps/web/dist-offline/index.html` directly in Chromium, Edge, or Firefox via `file:///`.

### Authoring Custom Practicals Without Editing 3D Engine Code

Read [`docs/CONTRIBUTING_EXPERIMENTS.md`](docs/CONTRIBUTING_EXPERIMENTS.md) for the `schemaVersion: "1.0"` JSON specification, valid breadboard hole/rail/instrument terminals, and domain rig fields. You can test any JSON file immediately via **Import JSON** in the web toolbar.

---

## Verification & Test Commands

All automated checks defined in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (plus manual live YouTube verification) run locally on Windows and are configured for `ubuntu-latest` CI:

```bash
# 1. Typecheck all three workspaces (@techne/engine, @techne/benches, @techne/web)
npm run typecheck

# 2. Run headless Vitest suites (67 tests across 13 files: 50 engine, 9 schema, 8 web utils)
npm test

# 3. Verify docs/LAB_VIDEOS.md matches data/practicals_catalog.json byte-for-byte
npm run verify:docs

# 4. Optional network check: self-test and verify live YouTube catalog links
npm run verify:videos

# 5. Build standard web bundle + single-file offline bundle
npm run build && npm run build:offline

# 6. Run Playwright browser E2E checks (requires running `npm run dev` on :5173 or `TECHNE_URL=...`)
npm run verify:e2e
npm run verify:offline
```

---

## Repository Layout

```text
techne/
├── apps/web/               # React + Three.js 3D workbench, 2D SVG/ELK schematics, instruments
├── packages/engine/        # Pure TypeScript MNA, NR nonlinear, AC, optics, EM, mechanics & D-H kernels
├── packages/benches/       # 34 practical preset configurations + community JSON schema validator
├── data/                   # practicals_catalog.json (34 practicals / 35 verified video links)
├── docs/                   # LAB_VIDEOS.md, CONTRIBUTING_EXPERIMENTS.md, showcase screenshots
├── scripts/                # Catalog & documentation parity verification scripts
├── tests/                  # Playwright E2E showcase (e2e_showcase.mjs) & offline verification
└── .github/workflows/      # GitHub Actions CI + GitHub Pages deployment workflow
```

---

## Documentation & Build Log

* [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — Core thesis, hardware specs, and solver architecture
* [`ROADMAP.md`](ROADMAP.md) — Brick-by-brick build plan (`Bricks 00–20`) and verification gates
* [`CHANGELOG.md`](CHANGELOG.md) — Append-only chronological ledger of builds, audits, and test results
* [`docs/CONTRIBUTING_EXPERIMENTS.md`](docs/CONTRIBUTING_EXPERIMENTS.md) — Community JSON `schemaVersion: "1.0"` authoring guide

## License

[MIT](LICENSE)
