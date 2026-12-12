# Project Context & Architecture Bible — Techne (`τέχνη`)

> **Project Home:** `I:\Career\techne` (Standalone open-source repository, **MIT License** · [github.com/Nomad1331/techne](https://github.com/Nomad1331/techne))  
> **Owner:** Talha Shaikh (`Nomad` / `@nomad1331`) · **Institution Context:** SIES GST (Nerul), B.Tech EXTC (Scheme `R-2024`, Sem I)  
> **Cold-Start Handoff Mandate:** Any new chat or model resuming this project MUST read [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md), [`ROADMAP.md`](ROADMAP.md), and the latest entries in [`CHANGELOG.md`](CHANGELOG.md) before touching code, and MUST append a timestamped verification entry to [`CHANGELOG.md`](CHANGELOG.md) after every Brick or change.
>
> **Why `Techne` (`τέχνη`):** Classical Greek distinction between passive book-theory (*episteme*) and **embodied, hands-on craft and practical know-how (*tekhne*)** — learning by wiring, turning knobs, swapping optical lenses, and seeing the physics react live.

---

## 1. Core Thesis & Problem Statement

Existing university virtual labs (e.g., standard VLab / OLabs click-through applets) suffer from two structural failures:
1. **Passive "Hit Go" Theater:** Students click one button and watch a pre-baked Highcharts curve appear without wiring a circuit, reading an instrument face, or feeling physical cause-and-effect.
2. **Broken Hardware-to-Paper Mapping:** Freshmen struggle in their first lab sessions because they cannot mentally translate a **physical 3D breadboard / optical bench / force rig** onto a **2D paper circuit schematic or Free Body Diagram (FBD)** — and have nowhere free to tinker safely before or after lab hours.

### Non-Negotiable Product Pillars
1. **Interactive Tactile Hardware (Zero "Auto-Solve" Theater):** Users physically wire 3D breadboards, turn coarse/fine rotary knobs on realistic lab equipment, toggle meter modes, swap optical color filter lenses by wavelength, slide vernier crosshairs, and adjust incline angles/weights.
2. **Real Solvers Behind Every Bench (No Hardcoded Lookup Curves):**
   - Electrical benches run a real **Modified Nodal Analysis (MNA)** + **AC Phasor** + **Damped Newton-Raphson** nonlinear circuit solver. Putting a resistor in the wrong bus, reversing a Zener/photodiode, or shorting an ammeter across rails produces genuine circuit failure/current-limit sag/blown fuse behavior.
   - Optics, quantum, sensor, and mechanics benches evaluate exact physical laws from first principles (interference OPD, diffraction, Gaussmeter Hall voltage, Callendar-Van Dusen Pt100, vector equilibrium, D-H matrices).
3. **Two-Way Live Twin (`3D Bench <-> 2D Schematic`):** Every wire/component placed on the 3D breadboard updates a canonical `BreadboardGraph` netlist, immediately rendering/updating the synchronized **2D paper circuit schematic** alongside the 3D bench. Hovering a component highlights its twin in both views.
4. **Three Modes Per Experiment:**
   - **Guided Mode:** Step-by-step wiring/setup coach that validates **graph/topology equivalence** (not brittle exact hole IDs) and catches common lab mistakes (e.g., ammeter wired in parallel, wrong PSU polarity).
   - **Assisted Tinker Mode:** Pre-wired rig ready to operate immediately — students turn knobs, swap lenses, read meters, log trials in an interactive Observation Table, plot graphs, and verify derivations.
   - **Freestyle Sandbox Mode:** Open workbench drawer with breadboard, Physitech Dual RPS, DMM, Function Generator, Oscilloscope, and passive/active parts to build and break any arbitrary circuit.
5. **100% Free & Open Source (`MIT`), Client-Side Static SPA:** Runs locally or via static hosting (GitHub Pages / Vercel) with zero paid APIs, zero accounts, and zero server dependencies.

---

## 2. Verified Practicals Inventory (31 Manual + 3 Syllabus Extensions = 34 Total)

> **Verification Status Key:** `VERIFIED` = read directly from uploaded manual index photo (`reference_assets/*.jpg`) or official SIES R-2024 PDF (`I:\Career\fe_syllabus_2024_25.pdf` / `I:\Career\syllabus\EXTC_FE_SE_Autonomous_R2024.pdf`).

### A. BEEE Lab (`FEL102`) — 11 Experiments (`VERIFIED` from `reference_assets/beee_manual_index.jpg`)
1. `BEEE-01` — Understand basic safety precautions in electrical lab and use of electronic components and measuring instruments. *(23/9/26)*
2. `BEEE-02` — Perform and verify Superposition theorem. *(30/9/26)*
3. `BEEE-03` — Perform and verify Thevenin theorem. *(7/10/26)*
4. `BEEE-04` — Perform and verify Norton's & Maximum power transfer theorem. *(14/10/26)*
5. `BEEE-05` — Perform and verify resonance in series RLC circuit. *(18/11/26)*
6. `BEEE-06` — Perform and verify Relationship between $I_L$ and $I_{ph}$ and $V_L$ and $V_{Ph}$ in three phase Star and delta connected load. *(18/11/26)*
7. `BEEE-07` — Perform Open Circuit (OC) and Short Circuit (SC) test on single phase transformer using virtual lab.
8. `BEEE-08` — Study and understand the concepts of DC motor and generator *(plus cutout/internal construction exploration)*. *(18/11/26)*
9. `BEEE-09` — Plot Zener diode voltage regulation characteristics. *(18/11/26)*
10. `BEEE-10` — Demonstrate BJT/FET as an amplifier *(and BJT switching behavior toggle)*. *(18/11/26)*
11. `BEEE-11*` — Verify results of given electrical circuit using simulation software *(cross-check panel comparing hand/Nodal calculations vs MNA/SPICE simulation output across BEEE 02–05 circuits)*. *(18/11/26)*

### B. Applied Physics Lab (`FEL1011`) — 11 Experiments (`VERIFIED` from `reference_assets/ap_manual_index.jpg`)
1. `AP-01` — Determination of thickness of thin wire using wedge shaped film *(LO3, 6/10)*.
2. `AP-02` — Temperature measurement by Pt100 and its calibration: application to resistive temperature sensing in industry *(LO5)*.
3. `AP-03` — Determine wavelength of laser beam *(diffraction grating, LO2, 13/10)*.
4. `AP-04` — Determination of numerical aperture of an optical fibre *(LO1, 22/10)*.
5. `AP-05` — Determination of Hall Coefficient *(LO4, 29/10)*.
6. `AP-06` — Study of Ultrasonic distance meter *(LO5, 29/10)*.
7. `AP-07` — Study of I-V characteristics of Photo diode *(LO4 — **Priority Faculty Demo**: removable/swappable wavelength color filter lenses + variable irradiance + Physitech RPS voltage knob)*.
8. `AP-08` — Study of Basic Operations of Scanning Electron Microscope (SEM) and Its Application to High-Resolution Materials Characterization *(LO6)*.
9. `AP-09` — Determination of Planck's constant by photocell *(LO4, 29/10 — swappable filter wavelengths + stopping potential knob)*.
10. `AP-10` — Determination of radius of curvature of a lens using Newton's Ring Experiment *(LO3, 22/10)*.
11. `AP-11` — Study of Basic Operations of Transmission Electron Microscope (TEM): Imaging and Diffraction for High-Resolution Materials Characterization *(LO6)*.

### C. AMRD Lab (`FEL104`) — 9 Manual Experiments + 3 Syllabus Extensions (`VERIFIED`)
*Manual Experiments `AMRD-01..09` read verbatim from `reference_assets/amrd_manual_index.jpg`:*
1. `AMRD-01` — Verification of the Principle of Resolved Parts of Forces / Verification of conditions of equilibrium of coplanar concurrent force systems.
2. `AMRD-02` — Verification of law of polygon of concurrent coplanar force system.
3. `AMRD-03` — Verification of conditions of equilibrium for coplanar non-concurrent non-parallel force system.
4. `AMRD-04` — Verification of Lami's theorem.
5. `AMRD-05` — Verification of law of moments with bell crank lever.
6. `AMRD-06` — Determination of forces in Jib Crane members.
7. `AMRD-07` — Parallel force system: Finding support reactions of beam.
8. `AMRD-08` — Determination of coefficient of friction between different surfaces.
9. `AMRD-09` — *Determination of coefficient of restitution of colliding bodies.

*Official `FEL104` Syllabus Extensions (`EXTC_FE_SE_Autonomous_R2024.pdf` pp. 40–41; included as Phase 5 capstone rigs):*
10. `AMRD-10` — Forward and Inverse kinematics Visualization of DH (Denavit-Hartenberg) parameters in RobAnalyzer-style 3D workspace.
11. `AMRD-11` — Interactive solver / programming exercise on determination of Resultant of Coplanar Force System.
12. `AMRD-12` — Interactive solver / programming exercise on Support Reactions (Fixed, Hinged, Roller supports).

---

## 3. Target Hardware Fidelity Specs (Observed From Lab Photo)

### Primary Bench Instrument: **Physitech `PHY 8240D` DC Regulated Dual Power Supply** (`reference_assets/physitech_phy8240d_rps.jpg`)
Every electrical/semiconductor bench replicates this exact dual-channel front panel interactively:
- **Dual Independent Channels (`CH1 Left`, `CH2 Right`):** Each `0–30 V` DC, `0–2 A` (configurable ceiling).
- **7-Segment Green LED Readout:** Displays live voltage (`V`) or current (`A`) depending on the physical **`VOLTS / AMPS`** toggle switch per channel.
- **Rotary Knobs (Mouse drag / wheel / fine step):**
  - `VOLTAGE COARSE` (grey fluted knob — `1.0 V` steps / coarse sweep)
  - `VOLTAGE FINE` (cream fluted knob — `0.05 V` precision trim)
  - `CURRENT LIMIT` (cream fluted knob — enforces CC/CV foldback when circuit demand exceeds setpoint!)
- **Switches & Terminals:**
  - `INT / EXT` toggle + `INPUT (- 100V +)` jacks
  - Main `POWER` toggle switch
  - `FUSE` cap + red **`FUSE BLOWN`** indicator lamp (lights up when student shorts rail with bypassed/faulted limit!)
  - Red `+` and Black `-` banana binding posts accepting draggable leads to breadboard rails or test rigs.

### Supporting Virtual Instruments
- **Digital Multimeter (DMM):** Rotary selector (`OFF`, `V⎓`, `V~`, `µA`, `mA`, `10A`, `Ω`, `Diode/Continuity beep`), `COM` / `VΩmA` / `10A` sockets, finite internal impedance (`10 MΩ` voltmeter, `100 Ω` `µA` shunt, `1 Ω` `mA` shunt, `0.05 Ω` `10A` shunt — wiring `µA/mA/10A` across a stiff voltage rail trips current limit/fuse!).
- **Dual-Channel Oscilloscope (CRO) + Function Generator:** Sine/square/triangle `Hz–MHz` sweep + Vpp knob for `BEEE-05` Series RLC resonance and `BEEE-10` BJT amplifier gain/clipping!

---

## 4. Technical Architecture & Repo Layout

### Stack Decision (Zero-Backend Static Web App)
- **UI & Build:** **React 19 + TypeScript + Vite + Tailwind CSS v4** (proven cleanly on host machine alongside `Node v24.12.0` in sibling `quantum-workbench`).
- **3D Rendering:** **Typed `three` (`Three.js`) Scene Controllers** mounted inside React panels (avoids `@react-three/fiber` React-19 peer lag, preserves direct WebGL lifecycle control, raycasting, and crisp 60fps knob/lens dragging without React state thrashing).
- **2D Synchronized Schematic & Plotting:** Pure **SVG Auto-Schematic Renderer** + lightweight SVG/Canvas live curve plotter (zero bloated chart wrappers).
- **Testing & Quality Gates:** **Vitest** (headless unit + physics conservation + checked-in analytical/SPICE golden fixtures + Four-Token `KNOWN-BAD-RED` tests) + **Playwright** (real browser WebGL + interaction + zero console error smoke tests).

### Modular "5 Declarative Benches" Architecture (Not 32 One-Off Apps)
```text
techne/
├── LICENSE                       # MIT License
├── PROJECT_CONTEXT.md            # This architecture & hardware bible
├── ROADMAP.md                    # Phase-by-phase, Brick-by-Brick execution plan
├── CHANGELOG.md                  # Append-only progress & verification log
├── README.md                     # Contributor quickstart, architecture, live demo
├── docs/
│   └── LAB_VIDEOS.md             # Verified YouTube practical links (verify-claims checked)
├── packages/
│   ├── engine/                   # Pure headless TypeScript physics & circuit kernels (0 DOM deps!)
│   │   ├── circuit/              # BreadboardGraph + TerminalRegistry, MNA DC/NR/Transient, AC Phasor, Island-ref guards
│   │   ├── optics/               # Wedge film, Newton's rings, Grating, Fibre NA, Photodiode, Planck photocell
│   │   ├── sensors/              # Pt100 Callendar-Van Dusen, Hall probe, Ultrasonic TOF, SEM/TEM state machine
│   │   └── mechanics/            # Vector equilibrium, Bell crank, Beams, Friction slip, Restitution, D-H kinematics
│   └── benches/                  # Declarative experiment schemas + 2D/3D scene manifests
└── apps/
    └── web/                      # Vite + React + Three.js interactive workbench UI (+ optional offline single-file build)
        ├── src/instruments/      # Physitech PHY 8240D, DMM, Function Gen, CRO, Optical Rail, Travelling Microscope
        ├── src/benches/          # 5 reusable 3D benches (Breadboard, AC/Machines, Optics, Mechanics, SEM/TEM/Sensors)
        ├── src/schematic/        # Declarative Guided/Assisted schematic + deterministic ELK Freestyle SVG fallback
        └── src/lab/              # Guided Mode validator, Assisted Mode, Freestyle Sandbox, Observation Table & Plotter
```

---

## 5. Non-Negotiable Engineering & Schedule Guardrails

1. **Execution Cadence & Academic Discipline (`Dec 12 – Jan 6`):**
   - `Phase 0` (verified YouTube practical index) + `Phase 1` (headless MNA/NR solver) proceed cleanly right now per Talha's explicit quota/sprint authorization (`Dec 12, 2026`), while keeping `I:\Career\notes\` and all ESE study docs untouched.
   - Maintain atomic brick-by-brick commits and update `CHANGELOG.md` after every verified change so work can pause/resume seamlessly around ESE (`Dec 28 – Jan 6`).
2. **Four-Token Verification Contract (`PASS`, `FAIL`, `KNOWN-BAD-RED`, `KNOWN-BAD-GREEN`):**
   - Every solver kernel must enforce conservation/domain laws and pass a known-bad sabotage test (e.g., removing a breadboard wire must drop current to `0 A`; shorting PSU terminals must trip CC/fuse without `NaN`; inserting a diode must fail the linear superposition test).
3. **Zero AI Slop & Honest Claims:**
   - Never commit `feat(scope): ...` conventional commit prefixes.
   - Never add unverified YouTube URLs or fake readings; every external URL in `docs/LAB_VIDEOS.md` must be fetched and title-verified by script before marking `VERIFIED`.
   - Keep `I:\Career\notes\` and all ESE documents completely untouched; keep `reference_assets/` strictly gitignored.
4. **Plain-English Explanations & Changelog Discipline:**
   - Explain non-trivial TypeScript/WebGL/MNA math intuitively first in chat and clean inline *why* comments.
   - Append to [`CHANGELOG.md`](CHANGELOG.md) after every completed Brick or meaningful repo change.
