import { describe, expect, it } from 'vitest';
import {
  compileBreadboardNetlist,
  createDefaultBenchRegistry,
  estimateEfficiencyFromOCSC,
  solveBridgeCrossCheck,
  solveDCMachine,
  solveNonlinearDC,
  solveTransformerBench,
  type CircuitComponent,
  type JumperWire,
} from '../src/index.js';

describe('Brick 12 Engine: Transformer OC/SC, DC Machine & Bridge Cross-Check', () => {
  it('verifies BEEE-07 Transformer OC core loss, SC copper loss, and OC+SC vs LOAD efficiency', () => {
    const oc = solveTransformerBench({
      mode: 'OC',
      variacVoltageV: 230,
      frequencyHz: 50,
      loadResistanceOhms: 50,
    });
    expect(oc.converged).toBe(true);
    expect(oc.v2V).toBeCloseTo(115, 0);
    // W0 = 230^2 / 850 = 62.24 W
    expect(oc.pCoreW).toBeGreaterThan(58);
    expect(oc.pCoreW).toBeLessThan(66);

    const sc = solveTransformerBench({
      mode: 'SC',
      variacVoltageV: 15,
      frequencyHz: 50,
      loadResistanceOhms: 50,
    });
    expect(sc.converged).toBe(true);
    expect(sc.pCopperW).toBeGreaterThan(20);
    expect(sc.v2V).toBeLessThan(1.0);

    // Direct LOAD efficiency near half-load should match OC+SC theoretical efficiency closely
    const loaded = solveTransformerBench({
      mode: 'LOAD',
      variacVoltageV: 230,
      frequencyHz: 50,
      loadResistanceOhms: 26.45, // V2^2 / R = 115^2 / 26.45 ~ 500 W (~0.5 kVA load)
    });
    expect(loaded.efficiencyPct).toBeGreaterThan(80);
    expect(loaded.efficiencyPct).toBeLessThan(95);

    const fullScaleI1 = 1000 / 230;
    const wScRated = sc.pCopperW * Math.pow(fullScaleI1 / sc.i1A, 2);
    const predEff = estimateEfficiencyFromOCSC({
      ratedVa: 1000,
      w0CoreW: oc.pCoreW,
      wScFullLoadW: wScRated,
      loadFraction: (loaded.v2V * loaded.i2A) / 1000,
      powerFactor: 1.0,
    });
    expect(Math.abs(predEff - loaded.efficiencyPct)).toBeLessThan(1.2);

    // KNOWN-BAD-RED: removing finite core-loss branch collapses OC core loss -> ~0 W
    const badOc = solveTransformerBench({
      mode: 'OC',
      variacVoltageV: 230,
      frequencyHz: 50,
      loadResistanceOhms: 50,
      transformer: { rcOhms: Number.POSITIVE_INFINITY },
    });
    expect(badOc.pCoreW).toBe(0);
  });

  it('verifies BEEE-08 DC Shunt Motor speed control, power conservation & KNOWN-BAD-RED open-field runaway', () => {
    const base = solveDCMachine({
      mode: 'MOTOR',
      supplyVoltageV: 220,
      armatureRheostatOhms: 0,
      fieldRheostatOhms: 0,
      loadTorqueNm: 1.2,
      primeMoverRpm: 1500,
      generatorLoadOhms: 50,
    });
    expect(base.fieldRunawayWarning).toBe(false);
    expect(base.speedRpm).toBeGreaterThan(1400);
    expect(base.speedRpm).toBeLessThan(1700);
    // Verify KVL power conservation: Va*Ia + Vf*If = Eb*Ia + Ia^2*Ra + If^2*Rf
    expect(base.electricalInputPowerW).toBeCloseTo(base.backEmfOrEgV * base.armatureCurrentA + base.copperLossW, 5);

    // Increasing field rheostat weakens flux -> motor speed MUST rise significantly!
    const weakened = solveDCMachine({
      mode: 'MOTOR',
      supplyVoltageV: 220,
      armatureRheostatOhms: 0,
      fieldRheostatOhms: 180,
      loadTorqueNm: 1.2,
      primeMoverRpm: 1500,
      generatorLoadOhms: 50,
    });
    expect(weakened.fieldCurrentA).toBeLessThan(base.fieldCurrentA);
    expect(weakened.speedRpm).toBeGreaterThan(base.speedRpm * 1.15);

    // Increasing armature rheostat drops speed cleanly
    const armDroop = solveDCMachine({
      mode: 'MOTOR',
      supplyVoltageV: 220,
      armatureRheostatOhms: 8.0,
      fieldRheostatOhms: 0,
      loadTorqueNm: 4.0,
      primeMoverRpm: 1500,
      generatorLoadOhms: 50,
    });
    expect(armDroop.speedRpm).toBeLessThan(base.speedRpm);

    // KNOWN-BAD-RED: breaking shunt field circuit triggers dangerous overspeed runaway (>3500 RPM + warning)!
    const runaway = solveDCMachine({
      mode: 'MOTOR',
      supplyVoltageV: 220,
      armatureRheostatOhms: 0,
      fieldRheostatOhms: 0,
      loadTorqueNm: 0.2,
      primeMoverRpm: 1500,
      generatorLoadOhms: 50,
      fieldOpenFault: true,
    });
    expect(runaway.fieldRunawayWarning).toBe(true);
    expect(runaway.speedRpm).toBeGreaterThan(3500);

    // Generator mode sanity check: E_g > V_t under load
    const gen = solveDCMachine({
      mode: 'GENERATOR',
      supplyVoltageV: 220,
      armatureRheostatOhms: 0,
      fieldRheostatOhms: 0,
      loadTorqueNm: 0,
      primeMoverRpm: 1500,
      generatorLoadOhms: 40,
    });
    expect(gen.backEmfOrEgV).toBeGreaterThan(gen.terminalVoltageV);
    expect(gen.terminalVoltageV).toBeGreaterThan(150);
  });

  it('matches BEEE-11* analytical Bridge/Thevenin math against live MNA solver to < 1e-6', () => {
    const components: CircuitComponent[] = [
      { id: 'PSU', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 12 },
      { id: 'R1', kind: 'resistor', pins: ['A10', 'A18'], resistanceOhms: 1000 },
      { id: 'R2', kind: 'resistor', pins: ['B18', 'BOT-:18'], resistanceOhms: 2200 },
      { id: 'R3', kind: 'resistor', pins: ['A10', 'A26'], resistanceOhms: 1500 },
      { id: 'R4', kind: 'resistor', pins: ['B26', 'BOT-:26'], resistanceOhms: 1000 },
      { id: 'RL', kind: 'resistor', pins: ['C18', 'C26'], resistanceOhms: 680 },
    ];
    const wires: JumperWire[] = [
      { id: 'w1', from: 'PHY8240D:CH1+', to: 'E10' },
      { id: 'w2', from: 'PHY8240D:CH1-', to: 'BOT-:5' },
    ];
    const netlist = compileBreadboardNetlist({ components, wires }, createDefaultBenchRegistry());
    const mna = solveNonlinearDC(netlist);
    expect(mna.converged).toBe(true);

    const vA = mna.nodeVoltages[netlist.terminalToNet['C18']];
    const vB = mna.nodeVoltages[netlist.terminalToNet['C26']];
    const iLoadMna = mna.branchCurrents.RL;

    const ana = solveBridgeCrossCheck({
      vsV: 12,
      r1Ohms: 1000,
      r2Ohms: 2200,
      r3Ohms: 1500,
      r4Ohms: 1000,
      rlOhms: 680,
    });
    expect(Math.abs(ana.vAAnalyticalV - vA)).toBeLessThan(1e-6);
    expect(Math.abs(ana.vBAnalyticalV - vB)).toBeLessThan(1e-6);
    expect(Math.abs(ana.iLoadAnalyticalA - iLoadMna)).toBeLessThan(1e-9);
  });
});
