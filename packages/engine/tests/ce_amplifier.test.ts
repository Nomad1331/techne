import { describe, expect, it } from 'vitest';
import {
  compileBreadboardNetlist,
  createDefaultBenchRegistry,
  encodeOhmsTo4Band,
  solveNonlinearDC,
  solveTransient,
  validate4BandAgainstOhms,
  type CircuitComponent,
  type JumperWire,
} from '../src/index.js';

function buildCeAmpCircuit(inputPeakV: number, freqHz = 1000) {
  const components: CircuitComponent[] = [
    { id: 'PSU', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 12 },
    {
      id: 'FGEN',
      kind: 'dc_voltage_source',
      pins: ['FGEN:SIG+', 'FGEN:GND'],
      voltageV: 0,
      sineOverlay: { amplitudeV: inputPeakV, frequencyHz: freqHz },
    },
    { id: 'R1', kind: 'resistor', pins: ['TOP+:16', 'B16'], resistanceOhms: 22000 },
    { id: 'R2', kind: 'resistor', pins: ['C16', 'BOT-:16'], resistanceOhms: 4700 },
    { id: 'Rc', kind: 'resistor', pins: ['TOP+:18', 'B18'], resistanceOhms: 2200 },
    { id: 'Re', kind: 'resistor', pins: ['E20', 'BOT-:20'], resistanceOhms: 470 },
    { id: 'Cin', kind: 'capacitor', pins: ['B10', 'E16'], capacitanceF: 10e-6 },
    { id: 'Ce', kind: 'capacitor', pins: ['A20', 'BOT-:21'], capacitanceF: 47e-6 },
    { id: 'Cout', kind: 'capacitor', pins: ['C18', 'C28'], capacitanceF: 10e-6 },
    { id: 'RL', kind: 'resistor', pins: ['E28', 'BOT-:28'], resistanceOhms: 10000 },
    { id: 'Q1', kind: 'bjt_npn', pins: ['D18', 'D16', 'D20'], betaF: 120 },
  ];

  const wires: JumperWire[] = [
    { id: 'w1', from: 'PHY8240D:CH1+', to: 'TOP+:5' },
    { id: 'w2', from: 'PHY8240D:CH1-', to: 'BOT-:5' },
    { id: 'w3', from: 'FGEN:SIG+', to: 'A10' },
    { id: 'w4', from: 'FGEN:GND', to: 'BOT-:8' },
  ];

  return compileBreadboardNetlist({ components, wires }, createDefaultBenchRegistry());
}

describe('Brick 10 Engine: BEEE-01 Color Decoder & BEEE-10 CE BJT Transient Clipping', () => {
  it('verifies DC Q-point, linear Class-A gain at 15 mV, and authentic Vce(sat)/cutoff clipping at 180 mV', () => {
    // 1. Check linear Class-A operation at small signal 15 mV
    const linNet = buildCeAmpCircuit(0.015, 1000);
    const dc = solveNonlinearDC(linNet);
    expect(dc.converged).toBe(true);
    const vBase = dc.nodeVoltages[linNet.terminalToNet['D16']];
    const vCol = dc.nodeVoltages[linNet.terminalToNet['D18']];
    const vEm = dc.nodeVoltages[linNet.terminalToNet['D20']];
    expect(vBase).toBeGreaterThan(1.9);
    expect(vBase).toBeLessThan(2.3);
    expect(vCol).toBeGreaterThan(4.0);
    expect(vCol).toBeLessThan(8.0);
    expect(vCol - vEm).toBeGreaterThan(2.0); // Active region!

    const trLin = solveTransient(linNet, { dtS: 1 / 40000, durationS: 0.002 });
    expect(trLin.converged).toBe(true);
    const outNetLin = linNet.terminalToNet['E28'];
    const vOutLin = trLin.samples.slice(20).map((s) => s.nodeVoltages[outNetLin]);
    const linMax = Math.max(...vOutLin);
    const linMin = Math.min(...vOutLin);
    const linGain = (linMax - linMin) / (2 * 0.015);
    expect(linGain).toBeGreaterThan(50);
    // Symmetric unclipped sine: |linMax + linMin| small compared to Vpp!
    expect(Math.abs(linMax + linMin) / (linMax - linMin)).toBeLessThan(0.18);

    // 2. KNOWN-BAD-RED / Clipping check: Overdrive 180 mV peak -> authentic asymmetric BJT cutoff/sat clipping!
    const clipNet = buildCeAmpCircuit(0.18, 1000);
    const trClip = solveTransient(clipNet, { dtS: 1 / 40000, durationS: 0.002 });
    expect(trClip.converged).toBe(true);
    const colNetClip = clipNet.terminalToNet['D18'];
    const vColClip = trClip.samples.slice(20).map((s) => s.nodeVoltages[colNetClip]);
    const clipMax = Math.max(...vColClip);
    const clipMin = Math.min(...vColClip);
    // Must stay bounded between emitter/Vce(sat) (>1V) and VCC (<=12.01V) organically without Math.clamp!
    expect(clipMax).toBeLessThanOrEqual(12.05);
    expect(clipMin).toBeGreaterThan(0.5);
    // Notice output swing saturates near cutoff rail (~11.9V) and Vce(sat), capping peak-to-peak far below linear extrapolated 18V!
    const colSwing = clipMax - clipMin;
    expect(colSwing).toBeLessThan(11.5);
  });

  it('decodes EIA 4-band resistor color codes and rejects KNOWN-BAD-RED mismatched bands', () => {
    const code1k = encodeOhmsTo4Band(1000);
    expect(code1k).toEqual({ band1: 1, band2: 0, multiplierPow: 2, tolerancePct: 5 });
    expect(validate4BandAgainstOhms(code1k, 1000).matched).toBe(true);

    // KNOWN-BAD-RED: Brown-Black-Orange (10 kOhm) must fail check against R1 = 1 kOhm!
    const mismatch = validate4BandAgainstOhms({ band1: 1, band2: 0, multiplierPow: 3, tolerancePct: 5 }, 1000);
    expect(mismatch.matched).toBe(false);
    expect(mismatch.decodedOhms).toBe(10000);
  });
});
