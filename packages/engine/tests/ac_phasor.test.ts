import { describe, expect, it } from 'vitest';
import {
  solveACPhasor,
  solveThreePhaseSystem,
  sweepSeriesRLC,
} from '../src/circuit/ac_phasor.js';

describe('Complex AC Phasor MNA Solver (Brick 09)', () => {
  it('reproduces Series RLC resonance peak f_r = 1/(2*pi*sqrt(LC)), zero phase, and Q-factor', () => {
    // R = 10 Ohm, L = 10 mH, C = 1 uF -> f_r = 1 / (2*pi*sqrt(1e-2 * 1e-6)) = 1591.549 Hz, Q = 10
    const r = 10;
    const l = 0.01;
    const c = 1e-6;
    const fExpected = 1 / (2 * Math.PI * Math.sqrt(l * c));

    const sweep = sweepSeriesRLC({
      rOhms: r,
      lHenries: l,
      cFarads: c,
      rmsV: 10,
      frequenciesHz: [500, 1000, fExpected, 2500, 4000],
    });

    expect(sweep.resonantFrequencyHz).toBeCloseTo(1591.55, 1);
    expect(sweep.qFactor).toBeCloseTo(10, 3);

    const resPt = sweep.points[2];
    expect(resPt.impedanceMagOhms).toBeCloseTo(10, 3);
    expect(Math.abs(resPt.impedancePhaseDeg)).toBeLessThan(0.01);
    expect(resPt.currentMagA).toBeCloseTo(1.0, 4); // V/R = 10V / 10 Ohm = 1.0 A RMS
    expect(resPt.powerFactor).toBeCloseTo(1.0, 4);
    // At resonance Q=10, reactive voltages VL and VC equal Q * Vs = 100 V and cancel cleanly!
    expect(resPt.vInductorV).toBeCloseTo(100, 1);
    expect(resPt.vCapacitorV).toBeCloseTo(100, 1);

    // Off-resonance current strictly drops
    expect(sweep.points[0].currentMagA).toBeLessThan(resPt.currentMagA * 0.25);
    expect(sweep.points[4].currentMagA).toBeLessThan(resPt.currentMagA * 0.25);
  });

  it('models Transformer T-equivalent with explicit shunt core-loss branch Rc || jXm for OC and SC tests', () => {
    // 230V / 115V (a=2) 1 kVA transformer: R1=1.2, L1=4mH, R2=0.3, L2=1mH, Rc=850 Ohm, Lm=1.8H
    const baseXfrm = {
      id: 'T1',
      kind: 'transformer_t' as const,
      pins: ['NET:P1', 'NET:0', 'NET:S1', 'NET:S2'] as [string, string, string, string],
      turnsRatio: 2,
      r1Ohms: 1.2,
      l1Henries: 4e-3,
      r2Ohms: 0.3,
      l2Henries: 1e-3,
      rcOhms: 850,
      lmHenries: 1.8,
    };

    // 1) Open-Circuit (OC) Test: 230V RMS on primary, secondary completely open
    const oc = solveACPhasor({
      frequencyHz: 50,
      referenceNode: 'NET:0',
      elements: [
        { id: 'V_OC', kind: 'ac_voltage_source', pins: ['NET:P1', 'NET:0'], rmsV: 230 },
        baseXfrm,
        { id: 'GND_REF', kind: 'resistor', pins: ['NET:S2', 'NET:0'], resistanceOhms: 1e9 },
      ],
    });

    expect(oc.converged).toBe(true);
    expect(oc.powerBalanceErrorVa).toBeLessThan(1e-7);
    const w0 = oc.branchPowers.T1.pWatts;
    // W0 approx 230^2 / 850 = 62.24 W core loss!
    expect(w0).toBeGreaterThan(55);
    expect(w0).toBeLessThan(70);
    // Open-circuit secondary V2 approx 230 / 2 = 115 V
    const vSec = Math.hypot(
      oc.nodeVoltages['NET:S1'].re - oc.nodeVoltages['NET:S2'].re,
      oc.nodeVoltages['NET:S1'].im - oc.nodeVoltages['NET:S2'].im,
    );
    expect(vSec).toBeCloseTo(115, 0);

    // 2) Short-Circuit (SC) Test: short secondary, apply reduced primary voltage Vsc (~15V)
    const sc = solveACPhasor({
      frequencyHz: 50,
      referenceNode: 'NET:0',
      elements: [
        { id: 'V_SC', kind: 'ac_voltage_source', pins: ['NET:P1', 'NET:0'], rmsV: 15 },
        baseXfrm,
        { id: 'SC_WIRE', kind: 'switch', pins: ['NET:S1', 'NET:S2'], closed: true },
        { id: 'GND_REF', kind: 'resistor', pins: ['NET:S2', 'NET:0'], resistanceOhms: 1e-3 },
      ],
    });
    expect(sc.converged).toBe(true);
    const wSc = sc.branchPowers.T1.pWatts;
    expect(wSc).toBeGreaterThan(20);
    // Confirm copper + core balance conservation
    expect(sc.powerBalanceErrorVa).toBeLessThan(1e-6);

    // 3) KNOWN-BAD-RED: removing finite Rc (rcOhms = Infinity) wrongly eliminates OC core loss W0 -> ~0
    const noCoreLoss = solveACPhasor({
      frequencyHz: 50,
      referenceNode: 'NET:0',
      elements: [
        { id: 'V_OC', kind: 'ac_voltage_source', pins: ['NET:P1', 'NET:0'], rmsV: 230 },
        { ...baseXfrm, rcOhms: Number.POSITIVE_INFINITY },
        { id: 'GND_REF', kind: 'resistor', pins: ['NET:S2', 'NET:0'], resistanceOhms: 1e9 },
      ],
    });
    expect(noCoreLoss.branchPowers.T1.pWatts).toBeLessThan(0.5);
  });

  it('verifies balanced 3-Phase Star (VL = sqrt(3)*Vph) and Delta (IL = sqrt(3)*Iph) ratios to 1.732 +- 0.001', () => {
    const star = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'STAR',
      lineVoltageRmsV: 415,
      neutralConnected: true,
      loads: [
        { resistanceOhms: 40, inductanceH: 0.05 },
        { resistanceOhms: 40, inductanceH: 0.05 },
        { resistanceOhms: 40, inductanceH: 0.05 },
      ],
    });

    expect(star.converged).toBe(true);
    expect(Math.abs(star.lineToPhaseVoltageRatio - Math.sqrt(3))).toBeLessThan(0.001);
    expect(Math.abs(star.lineToPhaseCurrentRatio - 1.0)).toBeLessThan(0.001);
    expect(star.iNeutralA.mag).toBeLessThan(1e-6); // Zero neutral current in balanced Y

    const delta = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'DELTA',
      lineVoltageRmsV: 415,
      loads: [
        { resistanceOhms: 60, inductanceH: 0.08 },
        { resistanceOhms: 60, inductanceH: 0.08 },
        { resistanceOhms: 60, inductanceH: 0.08 },
      ],
    });

    expect(delta.converged).toBe(true);
    expect(Math.abs(delta.lineToPhaseVoltageRatio - 1.0)).toBeLessThan(0.001);
    expect(Math.abs(delta.lineToPhaseCurrentRatio - Math.sqrt(3))).toBeLessThan(0.001);
  });

  it('KNOWN-BAD-RED: opening one 3-phase line breaks symmetry across ALL 3 phase currents and raises non-zero neutral current', () => {
    const openR = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'STAR',
      lineVoltageRmsV: 400,
      neutralConnected: true,
      openLines: { R: true },
      loads: [
        { resistanceOhms: 25, inductanceH: 0.02 },
        { resistanceOhms: 25, inductanceH: 0.02 },
        { resistanceOhms: 25, inductanceH: 0.02 },
      ],
    });

    expect(openR.converged).toBe(true);
    // Line R drops completely to ~0 while Y and B carry full phase current, forcing non-zero neutral current I_N!
    expect(openR.iLineRA.mag).toBeLessThan(1e-5);
    expect(openR.iLineYA.mag).toBeGreaterThan(8.0);
    expect(openR.iLineBA.mag).toBeGreaterThan(8.0);
    // Neutral current equals vector sum -(I_Y + I_B) (~same magnitude as 1 phase in 120-deg Y!)
    expect(openR.iNeutralA.mag).toBeGreaterThan(8.0);
    // Symmetry ratio must no longer falsely report uniform balanced current
    expect(openR.iLineRA.mag).not.toBeCloseTo(openR.iLineYA.mag, 1);

    // Floating Star (neutral disconnected + Line R open): phases Y and B now share line-to-line 400V in series -> V_phase drops!
    const floatingStarOpenR = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'STAR',
      lineVoltageRmsV: 400,
      neutralConnected: false,
      openLines: { R: true },
      loads: [
        { resistanceOhms: 25 },
        { resistanceOhms: 25 },
        { resistanceOhms: 25 },
      ],
    });
    expect(floatingStarOpenR.iLineRA.mag).toBeLessThan(1e-5);
    // Series pair 25 + 25 = 50 Ohm across 400V line -> I_Y = I_B = 400/50 = 8.0 A exact!
    expect(floatingStarOpenR.iLineYA.mag).toBeCloseTo(8.0, 2);
    expect(floatingStarOpenR.iLineBA.mag).toBeCloseTo(8.0, 2);
    // Phase voltages split in half (200V each instead of 230.9V!)
    expect(floatingStarOpenR.vPhaseYnV).toBeCloseTo(200, 0);
    expect(floatingStarOpenR.vPhaseBnV).toBeCloseTo(200, 0);
  });

  it('verifies Two-Wattmeter theorem (W1 + W2 = P, sqrt(3)(W1 - W2) = Q) in 3-wire Star and Delta', () => {
    const star3Wire = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'STAR',
      lineVoltageRmsV: 415,
      neutralConnected: false,
      loads: [
        { resistanceOhms: 50, inductanceH: 0.08 },
        { resistanceOhms: 50, inductanceH: 0.08 },
        { resistanceOhms: 50, inductanceH: 0.08 },
      ],
    });
    expect(star3Wire.wattmeter1W + star3Wire.wattmeter2W).toBeCloseTo(star3Wire.totalActivePowerW, 4);
    expect(Math.sqrt(3) * (star3Wire.wattmeter1W - star3Wire.wattmeter2W)).toBeCloseTo(
      star3Wire.totalReactivePowerVar,
      3,
    );

    const deltaLoad = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'DELTA',
      lineVoltageRmsV: 415,
      loads: [
        { resistanceOhms: 60, inductanceH: 0.1 },
        { resistanceOhms: 60, inductanceH: 0.1 },
        { resistanceOhms: 60, inductanceH: 0.1 },
      ],
    });
    expect(deltaLoad.wattmeter1W + deltaLoad.wattmeter2W).toBeCloseTo(deltaLoad.totalActivePowerW, 4);
    expect(Math.sqrt(3) * (deltaLoad.wattmeter1W - deltaLoad.wattmeter2W)).toBeCloseTo(
      deltaLoad.totalReactivePowerVar,
      3,
    );

    // Unbalanced 3-wire Star: W1 + W2 STILL equals total active power P rigorously!
    const unbalanced3Wire = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'STAR',
      lineVoltageRmsV: 415,
      neutralConnected: false,
      loads: [
        { resistanceOhms: 30, inductanceH: 0.04 },
        { resistanceOhms: 55, inductanceH: 0.08 },
        { resistanceOhms: 85, inductanceH: 0.02 },
      ],
    });
    expect(unbalanced3Wire.wattmeter1W + unbalanced3Wire.wattmeter2W).toBeCloseTo(
      unbalanced3Wire.totalActivePowerW,
      4,
    );

    // Wired 3P bench patch cords: unplugging Star bridge wire breaks PH3 current!
    const starWires = [
      { id: 'r', from: '3P:R_SUP', to: '3P:Z1_A' },
      { id: 'y', from: '3P:Y_SUP', to: '3P:Z2_A' },
      { id: 'b', from: '3P:B_SUP', to: '3P:Z3_A' },
      { id: 'n1', from: '3P:Z1_B', to: '3P:Z2_B' },
      { id: 'n2', from: '3P:Z2_B', to: '3P:Z3_B' },
      { id: 'n3', from: '3P:Z3_B', to: '3P:N_SUP' },
    ];
    const wiredStar = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'STAR',
      lineVoltageRmsV: 415,
      neutralConnected: true,
      wires: starWires,
      loads: [
        { resistanceOhms: 50, inductanceH: 0.08 },
        { resistanceOhms: 50, inductanceH: 0.08 },
        { resistanceOhms: 50, inductanceH: 0.08 },
      ],
    });
    expect(Math.abs(wiredStar.lineToPhaseVoltageRatio - Math.sqrt(3))).toBeLessThan(0.001);

    // KNOWN-BAD-RED: removing n1 floats Z1_B completely -> I_PH1 drops to ~0 A!
    const brokenStar = solveThreePhaseSystem({
      frequencyHz: 50,
      connection: 'STAR',
      lineVoltageRmsV: 415,
      neutralConnected: true,
      wires: starWires.filter((w) => w.id !== 'n1'),
      loads: [
        { resistanceOhms: 50, inductanceH: 0.08 },
        { resistanceOhms: 50, inductanceH: 0.08 },
        { resistanceOhms: 50, inductanceH: 0.08 },
      ],
    });
    expect(brokenStar.iPhase1A.mag).toBeLessThan(1e-6);
  });

  it('solves wired BEEE-05 Series RLC bench loop and detects KNOWN-BAD-RED open patch cord', () => {
    const fRes = 1 / (2 * Math.PI * Math.sqrt(0.015 * 1e-6));
    const elements = [
      { id: 'VAC', kind: 'ac_voltage_source' as const, pins: ['AC:SRC+', 'AC:SRC-'] as [string, string], rmsV: 10 },
      { id: 'AMM', kind: 'resistor' as const, pins: ['AC:AMM_IN', 'AC:AMM_OUT'] as [string, string], resistanceOhms: 0.05 },
      { id: 'RBOX', kind: 'resistor' as const, pins: ['AC:R_IN', 'AC:R_OUT'] as [string, string], resistanceOhms: 20 },
      { id: 'LBOX', kind: 'inductor' as const, pins: ['AC:L_IN', 'AC:L_OUT'] as [string, string], inductanceH: 0.015, seriesResistanceOhms: 0 },
      { id: 'CBOX', kind: 'capacitor' as const, pins: ['AC:C_IN', 'AC:C_OUT'] as [string, string], capacitanceF: 1e-6 },
    ];
    const closedWires = [
      { id: 'w1', from: 'AC:SRC+', to: 'AC:AMM_IN' },
      { id: 'w2', from: 'AC:AMM_OUT', to: 'AC:R_IN' },
      { id: 'w3', from: 'AC:R_OUT', to: 'AC:L_IN' },
      { id: 'w4', from: 'AC:L_OUT', to: 'AC:C_IN' },
      { id: 'w5', from: 'AC:C_OUT', to: 'AC:SRC-' },
    ];

    const closedSol = solveACPhasor({ frequencyHz: fRes, elements, wires: closedWires, referenceNode: 'AC:SRC-' });
    expect(closedSol.converged).toBe(true);
    expect(closedSol.branchCurrents.RBOX.mag).toBeCloseTo(10 / 20.05, 3);
    expect(Math.abs(closedSol.branchCurrents.RBOX.phaseDeg)).toBeLessThan(0.5);

    // KNOWN-BAD-RED: unplugging L_OUT -> C_IN opens the loop -> current collapses near zero
    const openWires = closedWires.filter((w) => w.id !== 'w4');
    const openSol = solveACPhasor({ frequencyHz: fRes, elements, wires: openWires, referenceNode: 'AC:SRC-' });
    expect(openSol.branchCurrents.RBOX.mag).toBeLessThan(1e-6);
  });
});
