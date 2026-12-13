# Contributing Experiments to Techne (`schemaVersion: "1.0"`)

Faculty and students can author or share new practicals without modifying the 3D engine by using a single declarative JSON document (`schemaVersion: "1.0"`).

You can test any JSON file directly in the running Techne web workbench via **Import JSON** in the top bar, or export any built-in lab as a starting template using **Export JSON**.

---

## 1. Top-Level Fields

| Field | Required | Description |
| :--- | :--- | :--- |
| `schemaVersion` | Yes | Must be `"1.0"`. |
| `id` | Yes | Unique alphanumeric ID starting with `[A-Za-z0-9]`, followed by `A-Z`, `a-z`, `0-9`, `_`, `.`, `*`, `-` (`2–48` chars total, e.g. `COMM-VDIV-01`). |
| `shortCode` | Yes | Compact chip label shown in the switcher (e.g. `CUSTOM-01`). |
| `title` | Yes | Practical title displayed in the header and printable lab sheet. |
| `subject` | Yes | One of `"AP"`, `"BEEE"`, `"AMRD"`, `"SANDBOX"`. |
| `benchType` | Yes | Target 3D bench engine (`"breadboard"`, `"ac_rlc"`, `"optics_planck"`, `"mech_beam"`, `"mech_robot_dh"`, etc.). |
| `formulaNote` | Yes | Key governing equation shown in the briefing/formula bar and observation printout. |
| `components` | Yes | Array of circuit parts (`[]` allowed for standalone non-breadboard benches). |
| `plotSpec` | Yes | `{ title, xLabel, yLabel, xKey, yKey }` plot axes (`xKey`: `psuCh1V`, `loadOhms`, `wavelengthNm`, `irradiance`, `frequencyHz`; `yKey`: `dmmValue`, `loadPowerMw`). |
| `defaultCamera` | No | `"overview"`, `"breadboard"`, `"psu"`, `"optics"`, `"dmm"`, or `"ac_bench"`. |
| `videoUrl` | No | `https://` or `http://` reference video link. |
| `assistedWires` | No | Pre-connected jumper wires `{ id, from, to, color? }`. |
| `guidedSteps` | No | Ordered procedure steps `{ id, title, detail, requiredWires? }`. |

---

## 2. Valid Breadboard & Bench Terminal Coordinates

Every pin in `components[].pins` and endpoint in `assistedWires[]` is verified by the MNA netlist compiler:

- **830-Tie-Point Breadboard Matrix:**
  - Top half vertical 5-pin strips: `A1`..`E63`
  - Bottom half vertical 5-pin strips (isolated across center trench): `F1`..`J63`
  - Power rails (1..50 columns or `:L` / `:R`): `TOP+:1..50`, `TOP-:1..50`, `BOT+:1..50`, `BOT-:1..50`
- **Bench Instrument Binding Posts & Jacks:**
  - Dual DC Power Supply (PHY 8240D): `PHY8240D:CH1+`, `PHY8240D:CH1-`, `PHY8240D:CH2+`, `PHY8240D:CH2-`
  - Digital Multimeter (DMM): `DMM:VOmA`, `DMM:10A`, `DMM:COM`
  - Function Generator & CRO: `FGEN:SIG+`, `FGEN:GND`, `CRO:CH1`, `CRO:CH2`, `CRO:GND`
  - Photodiode Rail: `OPTICS:PD_ANODE`, `OPTICS:PD_CATHODE`
  - AC / 3-Phase / Transformer Rigs: `AC:*`, `3P:*`, `XF:*` (exported by `createDefaultBenchRegistry()`)

---

## 3. Minimal Breadboard Example (Voltage Divider)

```json
{
  "schemaVersion": "1.0",
  "id": "COMM-VDIV-01",
  "shortCode": "VDIV-01",
  "title": "Loaded Voltage Divider Study",
  "subject": "BEEE",
  "benchType": "breadboard",
  "defaultCamera": "breadboard",
  "formulaNote": "V_out = V_in * (R2 || RL) / (R1 + (R2 || RL))",
  "initialCh1V": 10,
  "initialDmmMode": "DC_VOLTS",
  "components": [
    { "id": "R1", "kind": "resistor", "pins": ["TOP+:10", "B10"], "resistanceOhms": 1000 },
    { "id": "R2", "kind": "resistor", "pins": ["D10", "BOT-:10"], "resistanceOhms": 1000 },
    { "id": "RL", "kind": "resistor", "pins": ["E10", "BOT-:12"], "resistanceOhms": 2200 }
  ],
  "assistedWires": [
    { "id": "w1", "from": "PHY8240D:CH1+", "to": "TOP+:5", "color": "#ef4444" },
    { "id": "w2", "from": "PHY8240D:CH1-", "to": "BOT-:5", "color": "#1e293b" },
    { "id": "w3", "from": "A10", "to": "DMM:VOmA", "color": "#f59e0b" },
    { "id": "w4", "from": "BOT-:10", "to": "DMM:COM", "color": "#1e293b" }
  ],
  "variableLoadId": "RL",
  "plotSpec": {
    "title": "V_out vs Supply Voltage",
    "xLabel": "CH1 Voltage (V)",
    "yLabel": "V_out (V)",
    "xKey": "psuCh1V",
    "yKey": "dmmValue"
  },
  "guidedSteps": [
    {
      "id": "step-1",
      "title": "Measure loaded divider node",
      "detail": "Set CH1 = 10 V and verify DMM reads V_out across R2 || RL.",
      "requiredWires": [["A10", "DMM:VOmA"]]
    }
  ]
}
```

---

## 4. Supported Non-Breadboard Domain Benches

When specifying a domain `benchType`, include its matching `initial*` configuration object:

- Electrical / AC / Machines: `ac_rlc` (`initialAcRlc`), `three_phase` (`initialThreePhase`), `transformer` (`initialTransformer`), `dc_machine` (`initialDcMachine`)
- Applied Physics: `optics` (`initialOptics` optional), `optics_microscope` (`initialMicroscope`), `optics_laser` (`initialLaser`), `optics_planck` (`initialPlanck`), `sensor_pt100` (`initialPt100`), `sensor_hall` (`initialHall`), `sensor_ultrasonic` (`initialUltrasonic`), `em_sem` / `em_tem` (`initialElectronScope`)
- Applied Mechanics & Robotics: `mech_force_table` / `mech_force_board` / `mech_nonconcurrent` (`initialMechForceRig`), `mech_bell_crank` (`initialMechBellCrank`), `mech_jib_crane` (`initialMechJibCrane`), `mech_beam` (`initialMechBeam`), `mech_friction` (`initialMechFriction`), `mech_restitution` (`initialMechRestitution`), `mech_robot_dh` (`initialMechRobot`), `mech_code_vector` (`initialMechCodeVector`), `mech_code_beam` (`initialMechCodeBeam`)

Export any built-in lab via **Export JSON** in the web toolbar to get an exact schema template for that domain bench.

---

## 5. Offline Single-File Faculty Build (Zero Lab Wi-Fi Needed)

Faculty can generate a completely self-contained single HTML file (`dist-offline/index.html`) for classroom projectors or air-gapped lab PCs:

```bash
npm install
npm run typecheck
npm test
npm run build:offline
```

Open `apps/web/dist-offline/index.html` directly in any Chromium/Edge/Firefox browser.
