import { describe, expect, it } from 'vitest';
import {
  HALL_SAMPLES,
  airSpeedOfSoundMs,
  generateUltrasonicScope,
  pt100ResistanceOhms,
  recoverPt100TempC,
  regressHallCoefficient,
  regressPt100Alpha,
  regressUltrasonicSpeed,
  solveHallEffect,
  solvePt100,
  solveUltrasonic,
} from '../src/index.js';

describe('Brick 14 Sensors & Solid-State Physics (AP-02, AP-05, AP-06)', () => {
  it('matches IEC 60751 Callendar-Van Dusen curve within 0.05 ohm and Wheatstone bridge null', () => {
    expect(pt100ResistanceOhms(0)).toBeCloseTo(100.0, 4);
    const r100 = pt100ResistanceOhms(100);
    // IEC 60751 exact reference at 100 C is 138.5055 ohm
    expect(Math.abs(r100 - 138.5055)).toBeLessThan(0.05);
    expect(recoverPt100TempC(r100)).toBeCloseTo(100.0, 3);

    const balanced = solvePt100({ bathTempC: 80, bridgeBalanceOhms: pt100ResistanceOhms(80) });
    expect(balanced.isBridgeBalanced).toBe(true);
    expect(Math.abs(balanced.bridgeVoltageMv)).toBeLessThan(0.01);

    // KNOWN-BAD-RED: 2-wire uncompensated lead resistance shifts apparent temperature high
    const twoWireFault = solvePt100({ bathTempC: 80, twoWireLeadOhms: 1.5, bridgeBalanceOhms: pt100ResistanceOhms(80) });
    expect(twoWireFault.isBridgeBalanced).toBe(false);
    expect(twoWireFault.recoveredTempC).toBeGreaterThan(83);

    const trials = [20, 40, 60, 80, 100].map((t) => ({ tempC: t, resistanceOhms: pt100ResistanceOhms(t) }));
    const reg = regressPt100Alpha(trials);
    expect(reg.alphaPerC).toBeGreaterThan(0.0038);
    expect(reg.alphaPerC).toBeLessThan(0.0039);
    expect(reg.rSquared).toBeGreaterThan(0.9999);

    // Sub-zero Callendar-Van Dusen C-term round-trip recovery + NaN/duplicate regression guards
    const rSub = pt100ResistanceOhms(-50);
    expect(recoverPt100TempC(rSub)).toBeCloseTo(-50.0, 2);
    expect(regressPt100Alpha([{ tempC: 50, resistanceOhms: Number.NaN }, { tempC: 100, resistanceOhms: 138.5 }]).alphaPerC).toBe(0);
  });

  it('computes Hall Voltage and flips V_H sign cleanly when reversing electromagnet current or crystal polarity', () => {
    const pos = solveHallEffect({ sampleId: 'ge_p', coilCurrentA: 3.0, sampleCurrentMa: 5.0 });
    expect(pos.dominantCarrierSign).toBe('+');
    expect(pos.hallVoltageMv).toBeGreaterThan(5);

    // KNOWN-BAD-RED sign check: reversing coil polarity MUST negate B and V_H cleanly
    const rev = solveHallEffect({ sampleId: 'ge_p', coilCurrentA: -3.0, sampleCurrentMa: 5.0 });
    expect(rev.dominantCarrierSign).toBe('-');
    expect(rev.hallVoltageMv).toBeCloseTo(-pos.hallVoltageMv, 4);

    // Switching Ge p-type -> n-type at positive B MUST negate V_H sign
    const nType = solveHallEffect({ sampleId: 'ge_n', coilCurrentA: 3.0, sampleCurrentMa: 5.0 });
    expect(nType.dominantCarrierSign).toBe('-');
    expect(nType.hallVoltageMv).toBeLessThan(-5);

    // Fringe field attenuation when sliding Gaussmeter probe away from pole center
    const offCenter = solveHallEffect({ sampleId: 'ge_p', coilCurrentA: 3.0, sampleCurrentMa: 5.0, probeOffsetMm: 14 });
    expect(offCenter.effectiveFieldGauss).toBeCloseTo(pos.effectiveFieldGauss * 0.5, 1);

    const reg = regressHallCoefficient(
      [1, 2, 3, 4].map((ic) => {
        const s = solveHallEffect({ sampleId: 'ge_p', coilCurrentA: ic, sampleCurrentMa: 6.0 });
        return { ixMa: 6.0, bTesla: s.effectiveFieldTesla, vhMv: s.hallVoltageMv };
      }),
      HALL_SAMPLES.ge_p.thicknessMm,
    );
    expect(reg.recoveredRhM3PerC).toBeCloseTo(HALL_SAMPLES.ge_p.hallCoeffM3PerC, 5);
    expect(reg.inferredType).toBe('p-type');
  });

  it('models ultrasonic time-of-flight speed vs temperature, trace echo peak, and angled echo loss', () => {
    const c20 = airSpeedOfSoundMs(20);
    expect(c20).toBeCloseTo(343.2, 0);

    const d50 = solveUltrasonic({ reflectorCm: 50, ambientTempC: 20 });
    expect(d50.echoDetected).toBe(true);
    expect(d50.tofUs).toBeCloseTo((1.0 / c20) * 1e6, 1);

    // KNOWN-BAD-RED: extreme reflector tilt (40 deg) loses specular echo
    const tilted = solveUltrasonic({ reflectorCm: 50, ambientTempC: 20, reflectorAngleDeg: 40 });
    expect(tilted.echoDetected).toBe(false);

    const trace = generateUltrasonicScope({ reflectorCm: 60, ambientTempC: 25 }, 1400, 8000);
    expect(trace.length).toBe(1400);
    const rxPeakSample = trace.filter((s) => s.timeUs > 1000).reduce((a, b) => (Math.abs(b.mv) > Math.abs(a.mv) ? b : a));
    const expectedTof = solveUltrasonic({ reflectorCm: 60, ambientTempC: 25 }).tofUs;
    expect(Math.abs(rxPeakSample.timeUs - expectedTof)).toBeLessThan(40);
    // Degenerate scope/regression guards
    expect(generateUltrasonicScope({ reflectorCm: 60, ambientTempC: 25 }, 1, 8000).length).toBe(2);
    expect(regressHallCoefficient([{ ixMa: 5, bTesla: 0.3, vhMv: Number.NaN }], 0.5).recoveredRhM3PerC).toBe(0);
    expect(regressUltrasonicSpeed([{ distanceCm: 50, tofUs: 2900 }, { distanceCm: 50, tofUs: 2900 }]).recoveredSpeedMs).toBe(0);

    const reg = regressUltrasonicSpeed(
      [20, 40, 60, 80, 100].map((cm) => ({
        distanceCm: cm,
        tofUs: solveUltrasonic({ reflectorCm: cm, ambientTempC: 20 }).tofUs,
      })),
    );
    expect(reg.recoveredSpeedMs).toBeCloseTo(c20, 1);
    expect(reg.rSquared).toBeGreaterThan(0.99999);
  });
});
