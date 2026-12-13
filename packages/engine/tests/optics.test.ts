import { describe, expect, it } from 'vitest';
import {
  PLANCK_TRUE_J_S,
  computeWedgeThicknessUm,
  regressNewtonsRings,
  regressPlanckFromStopping,
  solveDiffractionGrating,
  solveNewtonsRings,
  solveOpticalFibreNA,
  solvePlanckPhotocell,
  solveWedgeFilm,
  toVernierReading,
  validateVernierReading,
} from '../src/index.js';

describe('Brick 13 Optics Physics Kernel (AP-01, AP-03, AP-04, AP-09, AP-10)', () => {
  it('validates Traveling Microscope 0.02mm LC Vernier MSR/VSR reading and rejects KNOWN-BAD-RED misread', () => {
    const r = toVernierReading(14.74);
    expect(r.msrMm).toBeCloseTo(14.0, 4);
    expect(r.vsrDiv).toBe(37);
    expect(r.formattedCm).toBe('1.474');

    const ok = validateVernierReading({ truePosMm: 14.74, studentMsrMm: 14.0, studentVsrDiv: 37 });
    expect(ok.matched).toBe(true);

    // KNOWN-BAD-RED: misreading VSR by +10 divisions (0.20 mm), fractional cheated MSR, out-of-range VSR, or NaN must fail!
    const bad = validateVernierReading({ truePosMm: 14.74, studentMsrMm: 14.0, studentVsrDiv: 47 });
    expect(bad.matched).toBe(false);
    expect(bad.errorMm).toBeCloseTo(0.2, 3);

    // Exact +/-0.04 mm (2-VSR-div) boundary must never reject due to float drift (e.g. 0.10 vs 0.06)
    expect(validateVernierReading({ truePosMm: 0.1, studentMsrMm: 0, studentVsrDiv: 3 }).matched).toBe(true);
    expect(validateVernierReading({ truePosMm: 0.02, studentMsrMm: -1, studentVsrDiv: 49 }).matched).toBe(false);
    expect(toVernierReading(Number.NaN).posMm).toBe(0);

    const cheatedMsr = validateVernierReading({ truePosMm: 14.74, studentMsrMm: 14.74, studentVsrDiv: 0 });
    expect(cheatedMsr.matched).toBe(false);
    const outRangeVsr = validateVernierReading({ truePosMm: 14.74, studentMsrMm: 14.0, studentVsrDiv: 73 });
    expect(outRangeVsr.matched).toBe(false);
    const nanInput = validateVernierReading({ truePosMm: 14.74, studentMsrMm: Number.NaN, studentVsrDiv: 37 });
    expect(nanInput.matched).toBe(false);
    expect(computeWedgeThicknessUm({ fringeWidthMm: 0, wavelengthNm: 589.3, plateLengthMm: 50, mu: 1 })).toBe(0);
  });

  it('reproduces Newtons Rings D_n^2 = 4n*lambda*R/mu within 0.01% and 1/sqrt(mu) medium shrinkage', () => {
    const air = solveNewtonsRings({ wavelengthNm: 589.3, lensRadiusMm: 1000, medium: 'air' });
    const reg = regressNewtonsRings({
      observations: air.rings.slice(0, 8).map((r) => ({ orderN: r.orderN, diameterMm: r.diameterMm })),
      wavelengthNm: 589.3,
      mu: 1.0,
    });
    expect(reg.rSquared).toBeGreaterThan(0.9999);
    expect(Math.abs(reg.radiusCurvatureMm - 1000) / 1000).toBeLessThan(0.001); // < 0.1%

    // Switching Air -> Water (mu = 1.333) shrinks EVERY ring diameter by exact 1/sqrt(1.333)
    const water = solveNewtonsRings({ wavelengthNm: 589.3, lensRadiusMm: 1000, medium: 'water' });
    const expectedRatio = 1 / Math.sqrt(1.333);
    air.rings.forEach((ringAir, idx) => {
      const ratio = water.rings[idx].diameterMm / ringAir.diameterMm;
      expect(ratio).toBeCloseTo(expectedRatio, 5);
    });
  });

  it('computes AP-01 Wedge Film thickness from fringe width cleanly', () => {
    const wedge = solveWedgeFilm({
      wavelengthNm: 589.3,
      wireThicknessUm: 45,
      plateLengthMm: 60,
      medium: 'air',
    });
    const recoveredUm = computeWedgeThicknessUm({
      fringeWidthMm: wedge.fringeWidthMm,
      wavelengthNm: 589.3,
      plateLengthMm: 60,
      mu: wedge.mu,
    });
    expect(recoveredUm).toBeCloseTo(45, 5);
  });

  it('verifies AP-03 constant-angle Diffraction Grating with screen edge clipping and AP-04 Optical Fibre NA recovery', () => {
    const nearDiff = solveDiffractionGrating({ wavelengthNm: 632.8, linesPerMm: 300, screenDistanceCm: 20, screenHalfWidthCm: 22 });
    const farDiff = solveDiffractionGrating({ wavelengthNm: 632.8, linesPerMm: 300, screenDistanceCm: 60, screenHalfWidthCm: 22 });
    const nearM2 = nearDiff.orders.find((o) => o.orderM === 2)!;
    const farM2 = farDiff.orders.find((o) => o.orderM === 2)!;
    // Diffraction angles MUST remain invariant with screen distance; moving screen back pushes m=2 off screen!
    expect(farM2.angleDeg).toBeCloseTo(nearM2.angleDeg, 8);
    expect(nearM2.onScreen).toBe(true);
    expect(farM2.onScreen).toBe(false);

    const diff = solveDiffractionGrating({ wavelengthNm: 632.8, linesPerMm: 600, screenDistanceCm: 50 });
    const m1 = diff.orders.find((o) => o.orderM === 1)!;
    expect(m1.measuredLambdaNm).toBeCloseTo(632.8, 3);
    expect(m1.angleDeg).toBeCloseTo((Math.asin(632.8e-6 * 600) * 180) / Math.PI, 4);

    const fibre = solveOpticalFibreNA({ n1Core: 1.492, n2Cladding: 1.417, screenDistanceMm: 30 });
    expect(fibre.measuredNA).toBeCloseTo(fibre.theoreticalNA, 6);
    expect(fibre.acceptanceAngleDeg).toBeGreaterThan(25);
  });

  it('verifies AP-09 Plancks constant V_s nulling and h regression within 0.1%', () => {
    const wavelengths = [405, 470, 525, 590];
    const trials = wavelengths.map((wavelengthNm) => {
      const p = solvePlanckPhotocell({ wavelengthNm, retardingVoltsV: 0 });
      const atStop = solvePlanckPhotocell({ wavelengthNm, retardingVoltsV: p.thresholdStoppingV });
      expect(atStop.photocurrentUa).toBe(0);
      expect(atStop.isNullPoint).toBe(true);
      return { wavelengthNm, stoppingVoltsV: p.thresholdStoppingV };
    });

    const reg = regressPlanckFromStopping(trials);
    expect(reg.percentError).toBeLessThan(0.1);
    expect(reg.planckMeasuredJS).toBeCloseTo(PLANCK_TRUE_J_S, 36);

    // 850 nm IR photon energy < 1.92 eV Cs-Sb work function -> zero photoemission!
    const ir = solvePlanckPhotocell({ wavelengthNm: 850, retardingVoltsV: 0 });
    expect(ir.aboveThreshold).toBe(false);
    expect(ir.photocurrentUa).toBe(0);

    // Physical LEAI-50 / PC-101 controls: inverse-square intensity scaling vs invariant V_s, multiplier overflow, forward polarity, & open drawtube
    const nearBright = solvePlanckPhotocell({ wavelengthNm: 470, retardingVoltsV: 0, distanceCm: 20, currentMultiplier: 0.001 });
    const farDim = solvePlanckPhotocell({ wavelengthNm: 470, retardingVoltsV: 0, distanceCm: 40, currentMultiplier: 1 });
    expect(nearBright.displayOverflow).toBe(true);
    expect(nearBright.displayString).toBe('1   ');
    expect(nearBright.photocurrentUa / farDim.photocurrentUa).toBeCloseTo(4.0, 4);
    expect(nearBright.thresholdStoppingV).toBeCloseTo(farDim.thresholdStoppingV, 6);

    const forwardBias = solvePlanckPhotocell({ wavelengthNm: 470, retardingVoltsV: 1.5, voltageDirection: 'forward' });
    expect(forwardBias.isNullPoint).toBe(false);
    expect(forwardBias.photocurrentUa).toBeGreaterThan(0.5);

    const openCap = solvePlanckPhotocell({ wavelengthNm: 850, filterInstalled: false, retardingVoltsV: 0 });
    expect(openCap.aboveThreshold).toBe(true);
    expect(openCap.photocurrentUa).toBeGreaterThan(0.5);

    const powerOff = solvePlanckPhotocell({ wavelengthNm: 470, retardingVoltsV: 0, powerOn: false });
    expect(powerOff.photocurrentUa).toBe(0);
    expect(powerOff.displayString).toBe('');
    expect(powerOff.isNullPoint).toBe(false);
  });
});
