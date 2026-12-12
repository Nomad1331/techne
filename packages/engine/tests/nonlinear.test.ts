import { describe, expect, it } from 'vitest';
import goldenRaw from '../fixtures/spice_golden/golden_circuits.json';
import { compileBreadboardNetlist } from '../src/circuit/breadboard.js';
import { solveNonlinearDC } from '../src/circuit/nonlinear.js';
import { solveTransient } from '../src/circuit/transient.js';
import type { BreadboardCircuitInput } from '../src/circuit/types.js';

interface GoldenFixtures {
  zener_sweep: Array<{ vin: number; vout: number; iz_reverse_mA: number }>;
  photodiode_spectral: Array<{ v_rev: number; wavelength: number | 'dark'; i_reverse_uA: number }>;
  bjt_ce_transfer: Array<{ vbb: number; vce: number; vbe: number; ic_mA: number }>;
  rc_step_analytical: Array<{ t_ms: number; vc_exact: number }>;
}

const golden = goldenRaw as GoldenFixtures;

describe('Brick 04 — Damped Newton-Raphson Nonlinear & Transient Solver', () => {
  it('PASS: matches independent SciPy golden Zener regulation sweep (<0.1% err) & conservation', () => {
    for (const row of golden.zener_sweep) {
      const net = compileBreadboardNetlist({
        components: [
          { id: 'vin', kind: 'dc_voltage_source', pins: ['NET:IN', 'NET:GND'], voltageV: row.vin },
          { id: 'rs', kind: 'resistor', pins: ['NET:IN', 'NET:OUT'], resistanceOhms: 220 },
          { id: 'rl', kind: 'resistor', pins: ['NET:OUT', 'NET:GND'], resistanceOhms: 1000 },
          {
            id: 'dz',
            kind: 'zener',
            pins: ['NET:GND', 'NET:OUT'],
            zenerVoltageV: 5.1,
            zenerResistanceOhms: 5.0,
            kneeCurrentA: 5e-3,
          },
        ],
      });
      const sol = solveNonlinearDC(net);
      expect(sol.converged).toBe(true);
      expect(sol.kclMaxResidualA).toBeLessThan(1e-8);
      expect(sol.tellegenPowerErrorW).toBeLessThan(1e-8);

      const vOut = sol.nodeVoltages[net.terminalToNet['NET:OUT']];
      expect(vOut).toBeCloseTo(row.vout, 4);
      expect(sol.deviceStates['dz'].currents.IzReverse * 1e3).toBeCloseTo(row.iz_reverse_mA, 3);
      expect(sol.deviceStates['dz'].region).toBe(row.vin >= 8 ? 'BREAKDOWN' : 'REVERSE');
    }
  });

  it('PASS: matches SciPy golden AP-07 Photodiode spectral filter sweeps via PHY 8240D & uA DMM', () => {
    for (const row of golden.photodiode_spectral) {
      const net = compileBreadboardNetlist({
        wires: [
          { id: 'w1', from: 'PHY8240D:CH1+', to: 'OPTICS:PD_CATHODE' },
          { id: 'w2', from: 'OPTICS:PD_ANODE', to: 'DMM:VOmA' },
          { id: 'w3', from: 'DMM:COM', to: 'PHY8240D:CH1-' },
        ],
        components: [
          {
            id: 'psu',
            kind: 'dc_voltage_source',
            pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'],
            voltageV: row.v_rev,
          },
          {
            id: 'pd',
            kind: 'photodiode',
            pins: ['OPTICS:PD_ANODE', 'OPTICS:PD_CATHODE'],
            wavelengthNm: row.wavelength,
            irradianceMwCm2: row.wavelength === 'dark' ? 0 : 1.5,
            activeAreaCm2: 0.04,
          },
          {
            id: 'dmm',
            kind: 'dmm',
            pins: ['DMM:VOmA', 'DMM:COM'],
            mode: 'DC_UA',
            socket: 'VOmA',
          },
        ],
      });
      const sol = solveNonlinearDC(net);
      expect(sol.converged).toBe(true);
      expect(sol.kclMaxResidualA).toBeLessThan(1e-8);
      expect(sol.dmmReadings['dmm'].unit).toBe('uA');
      expect(sol.dmmReadings['dmm'].value).toBeCloseTo(row.i_reverse_uA, 3);
    }
  });

  it('PASS: matches SciPy golden NPN BJT transfer sweep across Cutoff -> Active -> Saturation', () => {
    for (const row of golden.bjt_ce_transfer) {
      const net = compileBreadboardNetlist({
        components: [
          { id: 'vcc', kind: 'dc_voltage_source', pins: ['NET:VCC', 'NET:GND'], voltageV: 10 },
          { id: 'vbb', kind: 'dc_voltage_source', pins: ['NET:VBB', 'NET:GND'], voltageV: row.vbb },
          { id: 'rc', kind: 'resistor', pins: ['NET:VCC', 'NET:C'], resistanceOhms: 1000 },
          { id: 'rb', kind: 'resistor', pins: ['NET:VBB', 'NET:B'], resistanceOhms: 10000 },
          { id: 'q1', kind: 'bjt_npn', pins: ['NET:C', 'NET:B', 'NET:GND'] },
        ],
      });
      const sol = solveNonlinearDC(net);
      expect(sol.converged).toBe(true);
      expect(sol.kclMaxResidualA).toBeLessThan(1e-8);
      expect(sol.tellegenPowerErrorW).toBeLessThan(1e-8);

      const q = sol.deviceStates['q1'];
      expect(q.voltages.Vce).toBeCloseTo(row.vce, 4);
      expect(q.voltages.Vbe).toBeCloseTo(row.vbe, 4);
      expect(q.currents.Ic * 1e3).toBeCloseTo(row.ic_mA, 3);

      if (row.vbb <= 0.2) expect(q.region).toBe('CUTOFF');
      else if (row.vbb <= 1.2) expect(q.region).toBe('ACTIVE');
      else expect(q.region).toBe('SATURATION');
    }
  });

  it('PASS: solves RC step charging and produces authentic transient BJT CRO clipping without Math.clamp', () => {
    // 1. RC Step response compared against exact 10 * (1 - exp(-t/RC))
    const rcNet = compileBreadboardNetlist({
      components: [
        { id: 'vin', kind: 'dc_voltage_source', pins: ['NET:IN', 'NET:GND'], voltageV: 10 },
        { id: 'r1', kind: 'resistor', pins: ['NET:IN', 'NET:OUT'], resistanceOhms: 1000 },
        { id: 'c1', kind: 'capacitor', pins: ['NET:OUT', 'NET:GND'], capacitanceF: 10e-6, initialVoltageV: 0 },
      ],
    });
    const rcSol = solveTransient(rcNet, {
      dtS: 0.0001, // 0.1 ms step (100x finer than 10ms tau -> <0.25% Backward-Euler lag)
      durationS: 0.03,
      initializeFromDC: false,
    });
    expect(rcSol.converged).toBe(true);
    const outNet = rcNet.terminalToNet['NET:OUT'];
    for (const pt of golden.rc_step_analytical) {
      const sample = rcSol.samples.find((s) => Math.abs(s.timeS * 1000 - pt.t_ms) < 1e-6)!;
      expect(sample).toBeDefined();
      expect(Math.abs(sample.nodeVoltages[outNet] - pt.vc_exact)).toBeLessThan(0.03);
    }

    // 2. BEEE-10 Common-Emitter BJT amplifier driven by small vs overdriven 1kHz sine through coupling C
    const buildCeAmp = (ampV: number): BreadboardCircuitInput => ({
      components: [
        { id: 'vcc', kind: 'dc_voltage_source', pins: ['NET:VCC', 'NET:GND'], voltageV: 10 },
        {
          id: 'vin',
          kind: 'dc_voltage_source',
          pins: ['NET:SIG', 'NET:GND'],
          voltageV: 0,
          sineOverlay: { amplitudeV: ampV, frequencyHz: 1000 },
        },
        { id: 'cin', kind: 'capacitor', pins: ['NET:SIG', 'NET:B'], capacitanceF: 10e-6 },
        { id: 'r1', kind: 'resistor', pins: ['NET:VCC', 'NET:B'], resistanceOhms: 47000 },
        { id: 'r2', kind: 'resistor', pins: ['NET:B', 'NET:GND'], resistanceOhms: 10000 },
        { id: 'rc', kind: 'resistor', pins: ['NET:VCC', 'NET:C'], resistanceOhms: 2200 },
        { id: 're', kind: 'resistor', pins: ['NET:E', 'NET:GND'], resistanceOhms: 470 },
        { id: 'q1', kind: 'bjt_npn', pins: ['NET:C', 'NET:B', 'NET:E'] },
      ],
    });

    const smallNet = compileBreadboardNetlist(buildCeAmp(0.05));
    const smallTran = solveTransient(smallNet, { dtS: 0.00005, durationS: 0.002 });
    expect(smallTran.converged).toBe(true);
    const smallVc = smallTran.samples.map((s) => s.nodeVoltages[smallNet.terminalToNet['NET:C']]);
    expect(Math.min(...smallVc)).toBeGreaterThan(1.5);
    expect(Math.max(...smallVc)).toBeLessThan(9.5);

    const overdrivenNet = compileBreadboardNetlist(buildCeAmp(2.0));
    const overTran = solveTransient(overdrivenNet, { dtS: 0.00005, durationS: 0.002 });
    expect(overTran.converged).toBe(true);
    const overVc = overTran.samples.map((s) => s.nodeVoltages[overdrivenNet.terminalToNet['NET:C']]);
    // Must physically clip at cutoff ceiling (~10V) and saturation floor (<2V where Ve+Vce(sat) sits)!
    expect(Math.max(...overVc)).toBeGreaterThan(9.9);
    expect(Math.min(...overVc)).toBeLessThan(2.0);
  });

  it('KNOWN-BAD-RED: Zener fails linear Superposition, reversed Zener collapses to ~0.7V, and dark cap kills photocurrent', () => {
    // 1. Inserting Zener into linear Superposition MUST fail linearity check!
    // V1=8V alone -> Thevenin 4.0V (<5.1V, Iz ~ 0); V2=8V alone -> 4.0V (Iz ~ 0); Both 8V -> 8.0V (>5.1V breakdown, |Iz| ~ 28 mA!)
    const runZenerSum = (v1: number, v2: number) => {
      const net = compileBreadboardNetlist({
        components: [
          { id: 'v1', kind: 'dc_voltage_source', pins: ['NET:A', 'NET:GND'], voltageV: v1 },
          { id: 'v2', kind: 'dc_voltage_source', pins: ['NET:B', 'NET:GND'], voltageV: v2 },
          { id: 'r1', kind: 'resistor', pins: ['NET:A', 'NET:OUT'], resistanceOhms: 200 },
          { id: 'r2', kind: 'resistor', pins: ['NET:B', 'NET:OUT'], resistanceOhms: 200 },
          { id: 'dz', kind: 'zener', pins: ['NET:GND', 'NET:OUT'], zenerVoltageV: 5.1 },
        ],
      });
      return solveNonlinearDC(net).branchCurrents['dz'];
    };
    const iBoth = runZenerSum(8, 8);
    const iOnly1 = runZenerSum(8, 0);
    const iOnly2 = runZenerSum(0, 8);
    expect(Math.abs(iBoth - (iOnly1 + iOnly2))).toBeGreaterThan(0.02); // ~28 mA breakdown vs ~0 mA linear sum!

    // 2. Reversed Zener drops regulation from ~5.2V to ~0.7V forward clamp
    const reversedNet = compileBreadboardNetlist({
      components: [
        { id: 'vin', kind: 'dc_voltage_source', pins: ['NET:IN', 'NET:GND'], voltageV: 10 },
        { id: 'rs', kind: 'resistor', pins: ['NET:IN', 'NET:OUT'], resistanceOhms: 220 },
        { id: 'dz', kind: 'zener', pins: ['NET:OUT', 'NET:GND'], zenerVoltageV: 5.1 }, // Reversed!
      ],
    });
    const revSol = solveNonlinearDC(reversedNet);
    const vRevOut = revSol.nodeVoltages[reversedNet.terminalToNet['NET:OUT']];
    expect(vRevOut).toBeGreaterThan(0.5);
    expect(vRevOut).toBeLessThan(1.5); // Forward clamp + I*Rz (~1.15V), far below 5.1V Zener regulation
    expect(revSol.deviceStates['dz'].region).toBe('FORWARD');

    // 3. Dark cap on Photodiode drops uA current from ~29.5 uA down to <0.1 uA
    const darkNet = compileBreadboardNetlist({
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['NET:P', 'NET:N'], voltageV: 3 },
        {
          id: 'pd',
          kind: 'photodiode',
          pins: ['NET:A', 'NET:P'],
          wavelengthNm: 'dark',
          irradianceMwCm2: 0,
        },
        { id: 'dmm', kind: 'dmm', pins: ['NET:A', 'NET:N'], mode: 'DC_UA', socket: 'VOmA' },
      ],
    });
    const darkSol = solveNonlinearDC(darkNet);
    expect(darkSol.dmmReadings['dmm'].value).toBeLessThan(0.1);

    // 4. NMOS Cutoff vs Triode/Saturation switch
    const makeFet = (vg: number) =>
      solveNonlinearDC(
        compileBreadboardNetlist({
          components: [
            { id: 'vdd', kind: 'dc_voltage_source', pins: ['NET:VDD', 'NET:GND'], voltageV: 5 },
            { id: 'vgg', kind: 'dc_voltage_source', pins: ['NET:G', 'NET:GND'], voltageV: vg },
            { id: 'rd', kind: 'resistor', pins: ['NET:VDD', 'NET:D'], resistanceOhms: 1000 },
            { id: 'm1', kind: 'mosfet_n', pins: ['NET:D', 'NET:G', 'NET:GND'], thresholdV: 1.8, kN: 0.02 },
          ],
        }),
      );
    const fetOff = makeFet(0.5);
    const fetOn = makeFet(5.0);
    expect(fetOff.deviceStates['m1'].region).toBe('CUTOFF');
    expect(fetOff.deviceStates['m1'].currents.Id).toBeLessThan(1e-8);
    expect(fetOn.deviceStates['m1'].region).toBe('TRIODE');
    expect(fetOn.deviceStates['m1'].currents.Id).toBeGreaterThan(0.004);

    // 5. Inverted-Vds NMOS (V_S > V_D) must converge accurately with exact reverse Jacobian (signedGds = gm + gds)
    const invFet = solveNonlinearDC(
      compileBreadboardNetlist({
        components: [
          { id: 'vs', kind: 'dc_voltage_source', pins: ['NET:S', 'NET:GND'], voltageV: 5 },
          { id: 'vg', kind: 'dc_voltage_source', pins: ['NET:G', 'NET:GND'], voltageV: 5 },
          { id: 'rd', kind: 'resistor', pins: ['NET:D', 'NET:GND'], resistanceOhms: 1000 },
          { id: 'm_inv', kind: 'mosfet_n', pins: ['NET:D', 'NET:G', 'NET:S'], thresholdV: 1.8, kN: 0.02 },
        ],
      }),
    );
    expect(invFet.converged).toBe(true);
    expect(invFet.kclMaxResidualA).toBeLessThan(1e-8);
    // Symmetric NMOS with V_S=5V, V_G=5V acts as source-follower at D (V_D ≈ 2.6927V, Id ≈ -2.6927 mA)
    expect(invFet.deviceStates['m_inv'].currents.Id).toBeCloseTo(-0.00269266, 5);

    // 6. Non-finite transient steps and invalid photodiode shunt resistance must fail cleanly
    const badTran = solveTransient(compileBreadboardNetlist({ components: [{ id: 'r', kind: 'resistor', pins: ['A1', 'A5'], resistanceOhms: 100 }] }), {
      dtS: Number.POSITIVE_INFINITY,
      durationS: 0.01,
    });
    expect(badTran.converged).toBe(false);

    const badPd = solveNonlinearDC(
      compileBreadboardNetlist({
        components: [
          { id: 'pd', kind: 'photodiode', pins: ['A1', 'A5'], wavelengthNm: 635, irradianceMwCm2: 1, shuntResistanceOhms: 0 },
        ],
      }),
    );
    expect(badPd.converged).toBe(false);
  });
});
