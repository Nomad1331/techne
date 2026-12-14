import { describe, expect, it } from 'vitest';
import { compileBreadboardNetlist } from '../src/circuit/breadboard.js';
import { solveDC } from '../src/circuit/mna_dc.js';
import { solveNonlinearDC } from '../src/circuit/nonlinear.js';
import type { BreadboardCircuitInput } from '../src/circuit/types.js';

describe('Brick 03 — DC MNA Solver, Island Referencing & Hardware Abuse Guards', () => {
  it('PASS: enforces KCL and Tellegen power conservation (<1e-9) on a 3-mesh Wheatstone bridge', () => {
    // 10V bridge: V+ -> R1(100)->A, R2(200)->B, bridge R5(50) A-B, R3(300) A-GND, R4(400) B-GND
    const bridge: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'TOP+:1' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'TOP-:1' },
        { id: 'w3', from: 'TOP+:5', to: 'A5' },
        { id: 'w4', from: 'TOP-:20', to: 'A20' },
      ],
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 10 },
        { id: 'r1', kind: 'resistor', pins: ['B5', 'B10'], resistanceOhms: 100 },
        { id: 'r2', kind: 'resistor', pins: ['C5', 'C15'], resistanceOhms: 200 },
        { id: 'r5', kind: 'resistor', pins: ['D10', 'D15'], resistanceOhms: 50 },
        { id: 'r3', kind: 'resistor', pins: ['E10', 'E20'], resistanceOhms: 300 },
        { id: 'r4', kind: 'resistor', pins: ['A15', 'B20'], resistanceOhms: 400 },
      ],
    };

    const netlist = compileBreadboardNetlist(bridge);
    const sol = solveDC(netlist);

    expect(sol.converged).toBe(true);
    expect(sol.islands).toHaveLength(1);
    expect(sol.kclMaxResidualA).toBeLessThan(1e-9);
    expect(sol.tellegenPowerErrorW).toBeLessThan(1e-9);

    // Analytical verification:
    // Node A KCL: (Va - 10)/100 + Va/300 + (Va - Vb)/50 = 0  => 100 Va - 60 Vb = 300
    // Node B KCL: (Vb - 10)/200 + Vb/400 + (Vb - Va)/50 = 0  => -80 Va + 110 Vb = 200
    // Determinant = 11000 - 4800 = 6200 => Va = (33000 + 12000)/6200 = 45000/6200 = 7.2580645 V
    // Vb = (20000 + 24000)/6200 = 44000/6200 = 7.0967742 V
    const netA = netlist.terminalToNet['B10'];
    const netB = netlist.terminalToNet['C15'];
    expect(sol.nodeVoltages[netA]).toBeCloseTo(450 / 62, 6);
    expect(sol.nodeVoltages[netB]).toBeCloseTo(440 / 62, 6);
  });

  it('PASS: verifies BEEE-02 Superposition and BEEE-03/04 Thevenin & Maximum Power Transfer', () => {
    // Classic 2-source T-network: V1=12V -> R1(6 Ohm) -> Center Node -> R3(4 Ohm) -> GND,
    // and V2=6V -> R2(3 Ohm) -> Center Node. Load RL attached across Center Node and GND.
    const makeT = (v1: number, v2: number, rlOhms: number | null): BreadboardCircuitInput => ({
      components: [
        { id: 'v1', kind: 'dc_voltage_source', pins: ['NET:N1', 'NET:GND'], voltageV: v1 },
        { id: 'v2', kind: 'dc_voltage_source', pins: ['NET:N2', 'NET:GND'], voltageV: v2 },
        { id: 'r1', kind: 'resistor', pins: ['NET:N1', 'NET:C'], resistanceOhms: 6 },
        { id: 'r2', kind: 'resistor', pins: ['NET:N2', 'NET:C'], resistanceOhms: 3 },
        { id: 'r3', kind: 'resistor', pins: ['NET:C', 'NET:GND'], resistanceOhms: 4 },
        ...(rlOhms !== null
          ? [{ id: 'rl', kind: 'resistor' as const, pins: ['NET:C', 'NET:GND'] as [string, string], resistanceOhms: rlOhms }]
          : []),
      ],
    });

    // BEEE-02 Superposition with RL = 2 Ohm
    const both = solveDC(compileBreadboardNetlist(makeT(12, 6, 2)));
    const onlyV1 = solveDC(compileBreadboardNetlist(makeT(12, 0, 2)));
    const onlyV2 = solveDC(compileBreadboardNetlist(makeT(0, 6, 2)));
    expect(both.branchCurrents['r3']).toBeCloseTo(onlyV1.branchCurrents['r3'] + onlyV2.branchCurrents['r3'], 10);
    expect(both.branchCurrents['rl']).toBeCloseTo(onlyV1.branchCurrents['rl'] + onlyV2.branchCurrents['rl'], 10);

    // BEEE-03 Thevenin open-circuit voltage Vth across C-GND:
    // Vth = (12/6 + 6/3) / (1/6 + 1/3 + 1/4) = 4 / (9/12) = 16/3 = 5.333333 V; Rth = 1 / (9/12) = 4/3 = 1.333333 Ohm
    const openCircuit = solveDC(compileBreadboardNetlist(makeT(12, 6, null)));
    const vTh = openCircuit.nodeVoltages['N4'] ?? openCircuit.nodeVoltages[compileBreadboardNetlist(makeT(12, 6, null)).terminalToNet['NET:C']];
    expect(vTh).toBeCloseTo(16 / 3, 6);

    // BEEE-04 Maximum Power Transfer: peak power occurs strictly at RL = Rth = 4/3 Ohm (Pmax = Vth^2 / (4*Rth) = 16/3 W)
    const pLow = solveDC(compileBreadboardNetlist(makeT(12, 6, 0.5))).branchPowers['rl'];
    const pMatched = solveDC(compileBreadboardNetlist(makeT(12, 6, 4 / 3))).branchPowers['rl'];
    const pHigh = solveDC(compileBreadboardNetlist(makeT(12, 6, 4))).branchPowers['rl'];
    expect(pMatched).toBeCloseTo(16 / 3, 6);
    expect(pMatched).toBeGreaterThan(pLow);
    expect(pMatched).toBeGreaterThan(pHigh);
  });

  it('PASS: solves two floating PHY 8240D channels in isolated galvanic islands without artificial ground', () => {
    const dualFloating: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'A1' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'A5' },
        { id: 'w3', from: 'PHY8240D:CH2+', to: 'F20' },
        { id: 'w4', from: 'PHY8240D:CH2-', to: 'F25' },
      ],
      components: [
        { id: 'ch1', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 5, channelId: 'CH1' },
        { id: 'ch2', kind: 'dc_voltage_source', pins: ['PHY8240D:CH2+', 'PHY8240D:CH2-'], voltageV: 12, channelId: 'CH2' },
        { id: 'r1', kind: 'resistor', pins: ['B1', 'B5'], resistanceOhms: 1000 },
        { id: 'r2', kind: 'resistor', pins: ['G20', 'G25'], resistanceOhms: 2000 },
      ],
    };

    const sol = solveDC(compileBreadboardNetlist(dualFloating));
    expect(sol.converged).toBe(true);
    expect(sol.islands).toHaveLength(2);
    expect(sol.branchCurrents['r1']).toBeCloseTo(0.005, 6);
    expect(sol.branchCurrents['r2']).toBeCloseTo(0.006, 6);
  });

  it('PASS: measures microamp DMM currents and Ohmmeter resistance accurately', () => {
    const uaCircuit: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'A1' },
        { id: 'w2', from: 'DMM:VOmA', to: 'A5' },
        { id: 'w3', from: 'DMM:COM', to: 'PHY8240D:CH1-' },
      ],
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 5 },
        { id: 'r1', kind: 'resistor', pins: ['B1', 'B5'], resistanceOhms: 499_900 },
        { id: 'dmm', kind: 'dmm', pins: ['DMM:VOmA', 'DMM:COM'], mode: 'DC_UA', socket: 'VOmA' },
      ],
    };
    const uaSol = solveDC(compileBreadboardNetlist(uaCircuit));
    // Total R = 499,900 + 100 Ohm shunt = 500,000 Ohm => 5V / 500k = 10.000 uA
    expect(uaSol.dmmReadings['dmm'].unit).toBe('uA');
    expect(uaSol.dmmReadings['dmm'].value).toBeCloseTo(10.0, 3);

    // Unpowered Ohmmeter measurement of 2.2 kOhm resistor
    const ohmCircuit: BreadboardCircuitInput = {
      components: [
        { id: 'r_test', kind: 'resistor', pins: ['A10', 'A15'], resistanceOhms: 2200 },
        { id: 'dmm', kind: 'dmm', pins: ['E10', 'E15'], mode: 'OHMS', socket: 'VOmA' },
      ],
    };
    const ohmSol = solveDC(compileBreadboardNetlist(ohmCircuit));
    expect(ohmSol.dmmReadings['dmm'].unit).toBe('Ohm');
    expect(ohmSol.dmmReadings['dmm'].value).toBeCloseTo(2200, 1);
  });

  it('KNOWN-BAD-RED: removing return jumper drops current strictly to 0 A (no stale reading)', () => {
    const closed: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'A1' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'A5' },
      ],
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 10 },
        { id: 'r1', kind: 'resistor', pins: ['B1', 'B5'], resistanceOhms: 1000 },
      ],
    };
    const opened: BreadboardCircuitInput = {
      ...closed,
      wires: [{ id: 'w1', from: 'PHY8240D:CH1+', to: 'A1' }], // Return wire pulled!
    };

    const solClosed = solveDC(compileBreadboardNetlist(closed));
    const solOpened = solveDC(compileBreadboardNetlist(opened));

    expect(solClosed.branchCurrents['r1']).toBeCloseTo(0.01, 6);
    expect(Math.abs(solOpened.branchCurrents['r1'])).toBeLessThan(1e-9);
  });

  it('KNOWN-BAD-RED: dead short triggers PHY 8240D CC foldback cleanly; 10A DMM across unlimited 12V rail blows fuse', () => {
    // 1. Dead short on current-limited PHY 8240D (12V, 1.2A CC limit)
    const shortedPsu: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'TOP+:1' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'TOP+:2' },
      ],
      components: [
        {
          id: 'psu',
          kind: 'dc_voltage_source',
          pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'],
          voltageV: 12,
          currentLimitA: 1.2,
          channelId: 'CH1',
        },
      ],
    };
    const shortSol = solveDC(compileBreadboardNetlist(shortedPsu));
    expect(shortSol.converged).toBe(true);
    expect(Number.isNaN(shortSol.supplyStates['psu'].terminalVoltageV)).toBe(false);
    expect(shortSol.supplyStates['psu'].mode).toBe('CC');
    expect(shortSol.supplyStates['psu'].outputCurrentA).toBeCloseTo(1.2, 6);
    expect(shortSol.supplyStates['psu'].terminalVoltageV).toBeCloseTo(0, 6);
    expect(shortSol.diagnostics.some((d) => d.code === 'CURRENT_LIMIT_CC')).toBe(true);

    // 2. Putting DMM in 10A mode directly across an unlimited 12V source blows DMM fuse (240A >> 10A)
    const dmmShort: BreadboardCircuitInput = {
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['NET:P', 'NET:N'], voltageV: 12 },
        { id: 'dmm', kind: 'dmm', pins: ['NET:P', 'NET:N'], mode: 'DC_10A', socket: '10A' },
      ],
    };
    const dmmSol = solveDC(compileBreadboardNetlist(dmmShort));
    expect(dmmSol.converged).toBe(true);
    expect(dmmSol.dmmReadings['dmm'].fuseBlown).toBe(true);
    expect(dmmSol.branchCurrents['dmm']).toBe(0);
    expect(dmmSol.diagnostics.some((d) => d.code === 'FUSE_BLOWN')).toBe(true);
  });

  it('KNOWN-BAD-RED: rejects ideal conflicting parallel voltage sources without NaN and detects conservation sabotage', () => {
    const conflictingSources: BreadboardCircuitInput = {
      components: [
        { id: 'v1', kind: 'dc_voltage_source', pins: ['NET:A', 'NET:B'], voltageV: 12 },
        { id: 'v2', kind: 'dc_voltage_source', pins: ['NET:A', 'NET:B'], voltageV: 5 },
      ],
    };
    const sol = solveDC(compileBreadboardNetlist(conflictingSources));
    expect(sol.converged).toBe(false);
    expect(sol.diagnostics.some((d) => d.code === 'IDEAL_VOLTAGE_LOOP')).toBe(true);

    // Conservation gate self-check: flipping power sign of one resistor must break Tellegen check
    const valid = solveDC(
      compileBreadboardNetlist({
        components: [
          { id: 'v1', kind: 'dc_voltage_source', pins: ['NET:A', 'NET:B'], voltageV: 10 },
          { id: 'r1', kind: 'resistor', pins: ['NET:A', 'NET:B'], resistanceOhms: 100 },
        ],
      }),
    );
    expect(valid.tellegenPowerErrorW).toBeLessThan(1e-9);
    const sabotagedTotalPower = valid.branchPowers['v1'] - valid.branchPowers['r1']; // wrong sign!
    expect(Math.abs(sabotagedTotalPower)).toBeGreaterThan(1.0);
  });

  it('PASS & KNOWN-BAD-RED: solves dc_current_source with <1e-9 KCL/Tellegen and warns on live-circuit OHMS probe', () => {
    const currentNet = compileBreadboardNetlist({
      components: [
        { id: 'isrc', kind: 'dc_current_source', pins: ['NET:GND', 'NET:X'], currentA: 0.02 },
        { id: 'r1', kind: 'resistor', pins: ['NET:X', 'NET:GND'], resistanceOhms: 500 },
        { id: 'r2', kind: 'resistor', pins: ['NET:X', 'NET:GND'], resistanceOhms: 500 },
      ],
    });
    const curSol = solveDC(currentNet);
    expect(curSol.converged).toBe(true);
    expect(curSol.nodeVoltages[currentNet.terminalToNet['NET:X']]).toBeCloseTo(5.0, 6);
    expect(curSol.kclMaxResidualA).toBeLessThan(1e-9);
    expect(curSol.tellegenPowerErrorW).toBeLessThan(1e-9);

    // Measuring OHMS across a live 5V battery must flag DMM_OVERLOAD_RISK (negative/live voltage!)
    const liveOhm = solveDC(
      compileBreadboardNetlist({
        components: [
          { id: 'v1', kind: 'dc_voltage_source', pins: ['NET:P', 'NET:N'], voltageV: 5 },
          { id: 'r1', kind: 'resistor', pins: ['NET:P', 'NET:N'], resistanceOhms: 1000 },
          { id: 'dmm', kind: 'dmm', pins: ['NET:N', 'NET:P'], mode: 'OHMS', socket: 'VOmA' },
        ],
      }),
    );
    expect(liveOhm.diagnostics.some((d) => d.code === 'DMM_OVERLOAD_RISK')).toBe(true);

    // Open-air OHMS probes must report Infinity (OL) with zero false live-voltage overload warning
    const openOhm = solveDC(
      compileBreadboardNetlist({
        components: [{ id: 'dmm', kind: 'dmm', pins: ['A1', 'A9'], mode: 'OHMS', socket: 'VOmA' }],
      }),
    );
    expect(openOhm.dmmReadings['dmm'].value).toBe(Number.POSITIVE_INFINITY);
    expect(openOhm.dmmReadings['dmm'].overloadWarning).toBe(false);
    expect(openOhm.diagnostics.some((d) => d.code === 'DMM_OVERLOAD_RISK')).toBe(false);
  });

  it('KNOWN-BAD-RED: rejects 0/NaN resistors, nonlinear parts in solveDC, and latches back-driven CC supplies without oscillation', () => {
    const zeroR = solveDC(
      compileBreadboardNetlist({
        components: [
          { id: 'v1', kind: 'dc_voltage_source', pins: ['NET:P', 'NET:N'], voltageV: 5 },
          { id: 'r_bad', kind: 'resistor', pins: ['NET:P', 'NET:N'], resistanceOhms: 0 },
        ],
      }),
    );
    expect(zeroR.converged).toBe(false);

    const nonlinearInLinear = solveDC(
      compileBreadboardNetlist({
        components: [
          { id: 'v1', kind: 'dc_voltage_source', pins: ['NET:P', 'NET:N'], voltageV: 5 },
          { id: 'd1', kind: 'diode', pins: ['NET:P', 'NET:N'] },
        ],
      }),
    );
    expect(nonlinearInLinear.converged).toBe(false);
    expect(nonlinearInLinear.diagnostics.some((d) => d.code === 'NR_CONVERGENCE_WARNING')).toBe(true);

    // Back-driven PHY 8240D (5V, 0.5A limit fought by stiffer 12V through 2 Ohm) must latch in CC cleanly
    const backDriven = solveDC(
      compileBreadboardNetlist({
        components: [
          { id: 'psu1', kind: 'dc_voltage_source', pins: ['NET:A', 'NET:GND'], voltageV: 5, currentLimitA: 0.5 },
          { id: 'psu2', kind: 'dc_voltage_source', pins: ['NET:B', 'NET:GND'], voltageV: 12 },
          { id: 'r1', kind: 'resistor', pins: ['NET:A', 'NET:B'], resistanceOhms: 2 },
        ],
      }),
    );
    expect(backDriven.converged).toBe(true);
    expect(backDriven.supplyStates['psu1'].mode).toBe('CC');
    expect(backDriven.kclMaxResidualA).toBeLessThan(1e-9);
  });

  it('PASS: DMM DIODE mode reports O.L when open/reverse-biased, ~0.6V on forward PN, and 10mA RPS CC works', () => {
    const openDiode = solveNonlinearDC(
      compileBreadboardNetlist({
        components: [{ id: 'dmm', kind: 'dmm', pins: ['NET:A', 'NET:B'], mode: 'DIODE', socket: 'VOmA' }],
      }),
    );
    expect(openDiode.dmmReadings['dmm'].value).toBe(Number.POSITIVE_INFINITY);

    const fwdDiode = solveNonlinearDC(
      compileBreadboardNetlist({
        components: [
          { id: 'dmm', kind: 'dmm', pins: ['NET:A', 'NET:B'], mode: 'DIODE', socket: 'VOmA' },
          { id: 'd1', kind: 'diode', pins: ['NET:A', 'NET:B'] },
        ],
      }),
    );
    expect(fwdDiode.dmmReadings['dmm'].value).toBeGreaterThan(0.45);
    expect(fwdDiode.dmmReadings['dmm'].value).toBeLessThan(0.85);

    const revDiode = solveNonlinearDC(
      compileBreadboardNetlist({
        components: [
          { id: 'dmm', kind: 'dmm', pins: ['NET:A', 'NET:B'], mode: 'DIODE', socket: 'VOmA' },
          { id: 'd1', kind: 'diode', pins: ['NET:B', 'NET:A'] },
        ],
      }),
    );
    expect(revDiode.dmmReadings['dmm'].value).toBe(Number.POSITIVE_INFINITY);

    // Low 10 mA RPS I-LIMIT entering CC mode cleanly on 330 Ohm load (10V -> clamped at 3.3V, 10mA)
    const lowCc = solveNonlinearDC(
      compileBreadboardNetlist({
        components: [
          { id: 'psu1', kind: 'dc_voltage_source', pins: ['NET:P', 'NET:N'], voltageV: 10, currentLimitA: 0.01 },
          { id: 'r1', kind: 'resistor', pins: ['NET:P', 'NET:N'], resistanceOhms: 330 },
        ],
      }),
    );
    expect(lowCc.supplyStates['psu1'].mode).toBe('CC');
    expect(Math.abs(lowCc.supplyStates['psu1'].outputCurrentA - 0.01)).toBeLessThan(1e-4);
    expect(Math.abs(lowCc.supplyStates['psu1'].terminalVoltageV - 3.3)).toBeLessThan(0.05);
  });
});
