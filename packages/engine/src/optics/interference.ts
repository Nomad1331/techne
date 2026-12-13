export type OpticalMediumId = 'air' | 'water' | 'oil';

export const OPTICAL_MEDIA: Record<OpticalMediumId, { id: OpticalMediumId; label: string; mu: number }> = {
  air: { id: 'air', label: 'Air (μ = 1.000)', mu: 1.0 },
  water: { id: 'water', label: 'Water (μ = 1.333)', mu: 1.333 },
  oil: { id: 'oil', label: 'Cedar Oil (μ = 1.470)', mu: 1.47 },
};

export interface VernierReading {
  posMm: number;
  /** Main scale reading in whole mm (1.0 mm MSD matching 50-div 0.02 mm traveling microscope). */
  msrMm: number;
  /** Vernier division (0..49), where each division = 0.02 mm (50 VSD = 49 MSD). */
  vsrDiv: number;
  /** Formatted string in cm (standard traveling microscope scale: e.g. 1.474 cm). */
  formattedCm: string;
}

/**
 * Traveling microscope Vernier scale converter (standard college lab spec):
 * 1 MSD = 1.0 mm, 50 Vernier divisions = 49 mm => Least Count LC = 1 / 50 = 0.02 mm (0.002 cm).
 */
export function toVernierReading(posMm: number): VernierReading {
  const safeMm = Number.isFinite(posMm) ? posMm : 0;
  const clampedMm = Math.max(0, Math.min(180, safeMm));
  const roundedSteps = Math.round(clampedMm * 50); // integer 0.02 mm steps
  const msrMm = Math.floor(roundedSteps / 50); // integer 1.0 mm MSD
  const vsrDiv = roundedSteps - msrMm * 50; // 0..49
  const reconstructedMm = Number((msrMm + vsrDiv * 0.02).toFixed(2));
  return {
    posMm: reconstructedMm,
    msrMm,
    vsrDiv,
    formattedCm: (reconstructedMm / 10).toFixed(3),
  };
}

export function validateVernierReading(params: {
  truePosMm: number;
  studentMsrMm: number;
  studentVsrDiv: number;
  toleranceMm?: number;
}): {
  matched: boolean;
  studentPosMm: number;
  trueReading: VernierReading;
  errorMm: number;
} {
  const tol = params.toleranceMm ?? 0.04;
  const trueReading = toVernierReading(params.truePosMm);
  if (
    !Number.isFinite(params.truePosMm) ||
    !Number.isFinite(params.studentMsrMm) ||
    !Number.isFinite(params.studentVsrDiv)
  ) {
    return { matched: false, studentPosMm: 0, trueReading, errorMm: Infinity };
  }
  const msrWholeMm = Math.abs(params.studentMsrMm - Math.round(params.studentMsrMm)) < 1e-6;
  const msrInRange = params.studentMsrMm >= 0 && params.studentMsrMm <= 180;
  const vsrValid =
    Number.isInteger(params.studentVsrDiv) && params.studentVsrDiv >= 0 && params.studentVsrDiv <= 49;
  const studentPosMm = Number((params.studentMsrMm + params.studentVsrDiv * 0.02).toFixed(2));
  const errorMm = Number(Math.abs(studentPosMm - params.truePosMm).toFixed(6));
  return {
    matched: msrWholeMm && msrInRange && vsrValid && errorMm <= tol + 1e-6,
    studentPosMm,
    trueReading,
    errorMm,
  };
}

export interface WedgeFilmInput {
  wavelengthNm: number;
  wireThicknessUm: number;
  plateLengthMm: number;
  medium: OpticalMediumId;
}

export interface WedgeFilmResult {
  mu: number;
  fringeWidthMm: number;
  wedgeAngleRad: number;
  fringePositionsMm: number[];
}

export function solveWedgeFilm(input: WedgeFilmInput): WedgeFilmResult {
  const mu = OPTICAL_MEDIA[input.medium]?.mu ?? 1.0;
  const lambdaMm = Math.max(100, input.wavelengthNm) * 1e-6;
  const thicknessMm = Math.max(1, input.wireThicknessUm) * 1e-3;
  const lengthMm = Math.max(10, input.plateLengthMm);
  const wedgeAngleRad = thicknessMm / lengthMm;
  const fringeWidthMm = lambdaMm / (2 * mu * wedgeAngleRad);

  const fringePositionsMm: number[] = [];
  for (let k = 0; k <= 20; k++) {
    fringePositionsMm.push(5 + k * fringeWidthMm);
  }
  return {
    mu,
    fringeWidthMm,
    wedgeAngleRad,
    fringePositionsMm,
  };
}

export function wedgeIntensityAtX(xMm: number, fringeWidthMm: number, zeroOffsetMm = 5): number {
  const phase = (Math.PI * (xMm - zeroOffsetMm)) / Math.max(1e-6, fringeWidthMm);
  const s = Math.sin(phase);
  return s * s; // 0 (dark fringe) at integer multiples of fringeWidthMm
}

export function computeWedgeThicknessUm(params: {
  fringeWidthMm: number;
  wavelengthNm: number;
  plateLengthMm: number;
  mu: number;
}): number {
  if (params.fringeWidthMm <= 0 || params.mu <= 0 || params.wavelengthNm <= 0 || params.plateLengthMm <= 0) {
    return 0;
  }
  const lambdaMm = params.wavelengthNm * 1e-6;
  const tMm = (lambdaMm * params.plateLengthMm) / (2 * params.mu * params.fringeWidthMm);
  return tMm * 1000;
}

export interface NewtonsRingsInput {
  wavelengthNm: number;
  lensRadiusMm: number;
  medium: OpticalMediumId;
  centerMm?: number;
}

export interface NewtonRingEntry {
  orderN: number;
  radiusMm: number;
  diameterMm: number;
  diameterSqMm2: number;
  leftXMm: number;
  rightXMm: number;
}

export interface NewtonsRingsResult {
  mu: number;
  slope4LambdaRPerMu: number;
  rings: NewtonRingEntry[];
}

export function solveNewtonsRings(input: NewtonsRingsInput): NewtonsRingsResult {
  const mu = OPTICAL_MEDIA[input.medium]?.mu ?? 1.0;
  const lambdaMm = Math.max(100, input.wavelengthNm) * 1e-6;
  const R = Math.max(100, input.lensRadiusMm);
  const centerMm = input.centerMm ?? 20;
  const slope = (4 * lambdaMm * R) / mu;

  const rings: NewtonRingEntry[] = [];
  for (let n = 1; n <= 12; n++) {
    const r = Math.sqrt((n * lambdaMm * R) / mu);
    const d = 2 * r;
    rings.push({
      orderN: n,
      radiusMm: r,
      diameterMm: d,
      diameterSqMm2: d * d,
      leftXMm: centerMm - r,
      rightXMm: centerMm + r,
    });
  }
  return {
    mu,
    slope4LambdaRPerMu: slope,
    rings,
  };
}

export function newtonsRingIntensityAtOffset(
  radialOffsetMm: number,
  wavelengthNm: number,
  lensRadiusMm: number,
  mu: number,
): number {
  const lambdaMm = Math.max(100, wavelengthNm) * 1e-6;
  const phase = (Math.PI * mu * radialOffsetMm * radialOffsetMm) / (lambdaMm * Math.max(100, lensRadiusMm));
  const s = Math.sin(phase);
  return s * s; // Reflected dark center at r = 0
}

export function regressNewtonsRings(params: {
  observations: Array<{ orderN: number; diameterMm: number }>;
  wavelengthNm: number;
  mu: number;
}): { slopeMm2PerRing: number; radiusCurvatureMm: number; rSquared: number } {
  const pts = params.observations.map((o) => ({ x: o.orderN, y: o.diameterMm * o.diameterMm }));
  const n = pts.length;
  if (n < 2) return { slopeMm2PerRing: 0, radiusCurvatureMm: 0, rSquared: 0 };

  const meanX = pts.reduce((a, p) => a + p.x, 0) / n;
  const meanY = pts.reduce((a, p) => a + p.y, 0) / n;
  let num = 0;
  let den = 0;
  let ssTot = 0;
  for (const p of pts) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) * (p.x - meanX);
    ssTot += (p.y - meanY) * (p.y - meanY);
  }
  const slope = den > 1e-12 ? num / den : 0;
  const intercept = meanY - slope * meanX;
  let ssRes = 0;
  for (const p of pts) {
    const err = p.y - (slope * p.x + intercept);
    ssRes += err * err;
  }
  const lambdaMm = params.wavelengthNm * 1e-6;
  const radiusCurvatureMm = (params.mu * slope) / (4 * lambdaMm);
  return {
    slopeMm2PerRing: slope,
    radiusCurvatureMm,
    rSquared: ssTot > 1e-12 ? 1 - ssRes / ssTot : 1,
  };
}

export interface DiffractionOrder {
  orderM: number;
  sinTheta: number;
  angleDeg: number;
  screenYCm: number;
  measuredLambdaNm: number;
  /** True only when |screenYCm| lands within the physical screen half-width. */
  onScreen: boolean;
}

export interface DiffractionResult {
  gratingElementMm: number;
  maxOrder: number;
  screenHalfWidthCm: number;
  orders: DiffractionOrder[];
}

export function solveDiffractionGrating(params: {
  wavelengthNm: number;
  linesPerMm: number;
  screenDistanceCm: number;
  screenHalfWidthCm?: number;
}): DiffractionResult {
  const dMm = 1 / Math.max(10, params.linesPerMm);
  const lambdaMm = Math.max(100, params.wavelengthNm) * 1e-6;
  const maxOrder = Math.floor(dMm / lambdaMm);
  const screenHalfWidthCm = params.screenHalfWidthCm ?? 22;

  const orders: DiffractionOrder[] = [];
  for (let m = -Math.min(4, maxOrder); m <= Math.min(4, maxOrder); m++) {
    const sinTheta = (m * lambdaMm) / dMm;
    if (Math.abs(sinTheta) >= 0.999) continue;
    const rad = Math.asin(sinTheta);
    const screenYCm = params.screenDistanceCm * Math.tan(rad);
    const measuredLambdaNm = m !== 0 ? ((dMm * Math.sin(Math.atan2(screenYCm, params.screenDistanceCm))) / m) * 1e6 : params.wavelengthNm;
    orders.push({
      orderM: m,
      sinTheta,
      angleDeg: (rad * 180) / Math.PI,
      screenYCm,
      measuredLambdaNm,
      onScreen: Math.abs(screenYCm) <= screenHalfWidthCm,
    });
  }

  return { gratingElementMm: dMm, maxOrder, screenHalfWidthCm, orders };
}

export interface OpticalFibreInput {
  n1Core: number;
  n2Cladding: number;
  screenDistanceMm: number;
}

export interface OpticalFibreResult {
  theoreticalNA: number;
  acceptanceAngleDeg: number;
  spotDiameterMm: number;
  measuredNA: number;
}

export function solveOpticalFibreNA(input: OpticalFibreInput): OpticalFibreResult {
  const n1 = Math.max(1.01, input.n1Core);
  const n2 = Math.min(n1 - 1e-4, Math.max(1.0, input.n2Cladding));
  const na = Math.min(0.999, Math.sqrt(n1 * n1 - n2 * n2));
  const thetaRad = Math.asin(na);
  const L = Math.max(5, input.screenDistanceMm);
  const D = 2 * L * Math.tan(thetaRad);
  const measuredNA = D / Math.sqrt(4 * L * L + D * D);
  return {
    theoreticalNA: na,
    acceptanceAngleDeg: (thetaRad * 180) / Math.PI,
    spotDiameterMm: D,
    measuredNA,
  };
}

export const PLANCK_TRUE_J_S = 6.62607015e-34;
export const ELEMENTARY_CHARGE_C = 1.602176634e-19;
export const SPEED_OF_LIGHT_M_S = 2.99792458e8;

export interface PhotocellInput {
  wavelengthNm: number;
  workFunctionEv?: number;
  retardingVoltsV: number;
  intensityMwCm2?: number;
  powerOn?: boolean;
  voltageDirection?: 'reverse' | 'forward';
  lampIntensityPct?: number;
  distanceCm?: number;
  filterInstalled?: boolean;
  currentMultiplier?: 1 | 0.1 | 0.01 | 0.001;
}

export interface PhotocellResult {
  frequencyHz: number;
  photonEnergyEv: number;
  thresholdStoppingV: number;
  photocurrentUa: number;
  aboveThreshold: boolean;
  isNullPoint: boolean;
  displayMultiplier: number;
  displayScaledValue: number;
  displayOverflow: boolean;
  displayString: string;
  irradianceFactor: number;
}

export function solvePlanckPhotocell(input: PhotocellInput): PhotocellResult {
  const phiEv = input.workFunctionEv ?? 1.92;
  const filterInstalled = input.filterInstalled ?? true;
  // Open unfiltered broadband halogen/mercury bulb emits UV-violet down to ~385 nm
  const effLambdaNm = filterInstalled ? input.wavelengthNm : 385;
  const lambdaM = Math.max(100, effLambdaNm) * 1e-9;
  const freqHz = SPEED_OF_LIGHT_M_S / lambdaM;
  const photonEnergyEv = (PLANCK_TRUE_J_S * freqHz) / ELEMENTARY_CHARGE_C;
  const thresholdStoppingV = Math.max(0, photonEnergyEv - phiEv);
  const aboveThreshold = photonEnergyEv > phiEv;

  const powerOn = input.powerOn ?? true;
  const lampPct = input.lampIntensityPct ?? 100;
  const distCm = Math.max(10, input.distanceCm ?? 30);
  const baseIntensity = input.intensityMwCm2 ?? 18;
  // Physical inverse-square irradiance scaling normalized around 30 cm baseline
  const irradianceFactor = powerOn ? (lampPct / 100) * ((30 / distCm) * (30 / distCm)) : 0;
  const satCurrentUa = baseIntensity * 0.065 * irradianceFactor; // ~1.17 uA max -> tests all 4 multiplier ranges!

  const dir = input.voltageDirection ?? 'reverse';
  const vMag = Math.max(0, input.retardingVoltsV);

  let photocurrentUa = 0;
  if (powerOn && lampPct > 0 && aboveThreshold) {
    if (dir === 'forward') {
      // Accelerating polarity drives electrons toward saturation plateau (never drops to zero)
      photocurrentUa = satCurrentUa * (1 + 0.18 * Math.tanh(vMag / 0.7));
    } else if (vMag < thresholdStoppingV) {
      const frac = 1 - vMag / thresholdStoppingV;
      photocurrentUa = satCurrentUa * Math.pow(frac, 1.35);
    }
  }

  const mult = input.currentMultiplier ?? 1;
  const scaled = photocurrentUa / mult;
  const overflow = powerOn && scaled > 1.999;
  const displayString = !powerOn ? '' : overflow ? '1   ' : scaled.toFixed(3);

  const isNullPoint =
    powerOn &&
    lampPct > 0 &&
    filterInstalled &&
    dir === 'reverse' &&
    aboveThreshold &&
    Math.abs(vMag - thresholdStoppingV) <= 0.015;

  return {
    frequencyHz: freqHz,
    photonEnergyEv,
    thresholdStoppingV,
    photocurrentUa,
    aboveThreshold,
    isNullPoint,
    displayMultiplier: mult,
    displayScaledValue: scaled,
    displayOverflow: overflow,
    displayString,
    irradianceFactor,
  };
}

export function regressPlanckFromStopping(
  trials: Array<{ wavelengthNm: number; stoppingVoltsV: number }>,
): { planckMeasuredJS: number; workFunctionEv: number; percentError: number } {
  if (trials.length < 2) {
    return { planckMeasuredJS: 0, workFunctionEv: 0, percentError: 100 };
  }
  const pts = trials.map((t) => ({
    x: SPEED_OF_LIGHT_M_S / (t.wavelengthNm * 1e-9), // frequency Hz
    y: t.stoppingVoltsV,
  }));
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of pts) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) * (p.x - mx);
  }
  const slopeVPerHz = den > 1e-9 ? num / den : 0; // = h / e
  const interceptV = my - slopeVPerHz * mx; // = -phi / e
  const planckMeasuredJS = slopeVPerHz * ELEMENTARY_CHARGE_C;
  const workFunctionEv = -interceptV;
  const percentError = (Math.abs(planckMeasuredJS - PLANCK_TRUE_J_S) / PLANCK_TRUE_J_S) * 100;
  return { planckMeasuredJS, workFunctionEv, percentError };
}
