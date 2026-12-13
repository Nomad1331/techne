import { ELEMENTARY_CHARGE_C } from '../optics/interference.js';

// ── AP-02: Pt100 Platinum RTD (IEC 60751) & Wheatstone Calibration ─────────

export const PT100_R0_OHMS = 100.0;
export const PT100_A = 3.9083e-3;
export const PT100_B = -5.775e-7;
export const PT100_C = -4.183e-12;

export interface Pt100Input {
  bathTempC: number;
  twoWireLeadOhms?: number;
  bridgeBalanceOhms?: number;
  bridgeRefOhms?: number;
  excitationV?: number;
}

export interface Pt100Result {
  bathTempC: number;
  trueResistanceOhms: number;
  measuredResistanceOhms: number;
  recoveredTempC: number;
  bridgeBalanceOhms: number;
  bridgeVoltageMv: number;
  isBridgeBalanced: boolean;
}

/** Exact IEC 60751 Callendar-Van Dusen resistance for Pt100 (ohms). */
export function pt100ResistanceOhms(tempC: number): number {
  const t = Number.isFinite(tempC) ? tempC : 0;
  if (t >= 0) {
    return PT100_R0_OHMS * (1 + PT100_A * t + PT100_B * t * t);
  }
  return PT100_R0_OHMS * (1 + PT100_A * t + PT100_B * t * t + PT100_C * (t - 100) * t * t * t);
}

/** Inverse Callendar-Van Dusen temperature recovery from Pt100 resistance (T >= -200 °C). */
export function recoverPt100TempC(resistanceOhms: number): number {
  if (!Number.isFinite(resistanceOhms) || resistanceOhms <= 0) return -200;
  if (resistanceOhms >= PT100_R0_OHMS) {
    const disc = PT100_A * PT100_A - 4 * PT100_B * (1 - resistanceOhms / PT100_R0_OHMS);
    return (-PT100_A + Math.sqrt(Math.max(0, disc))) / (2 * PT100_B);
  }
  // Newton-Raphson refinement for sub-zero C term
  let t = (resistanceOhms / PT100_R0_OHMS - 1) / PT100_A;
  for (let i = 0; i < 6; i++) {
    const f = pt100ResistanceOhms(t) - resistanceOhms;
    const df =
      PT100_R0_OHMS *
      (PT100_A + 2 * PT100_B * t + PT100_C * (4 * t * t * t - 300 * t * t));
    if (Math.abs(df) < 1e-12) break;
    t -= f / df;
  }
  return t;
}

export function solvePt100(input: Pt100Input): Pt100Result {
  const bathTempC = Number.isFinite(input.bathTempC) ? input.bathTempC : 0;
  const rTrue = pt100ResistanceOhms(bathTempC);
  const lead = Number.isFinite(input.twoWireLeadOhms) ? Math.max(0, input.twoWireLeadOhms!) : 0;
  const rMeasured = rTrue + lead;
  const rRef = Number.isFinite(input.bridgeRefOhms) ? Math.max(10, input.bridgeRefOhms!) : 100;
  const rBal = Number.isFinite(input.bridgeBalanceOhms) ? Math.max(1, input.bridgeBalanceOhms!) : 100;
  const vExc = Number.isFinite(input.excitationV) ? input.excitationV! : 2.0;

  // Wheatstone differential voltage: (R_measured / (R_ref + R_measured) - R_bal / (R_ref + R_bal)) * V_exc
  const vDiffV =
    vExc * (rMeasured / (rRef + rMeasured) - rBal / (rRef + rBal));
  const vDiffMv = vDiffV * 1000;

  return {
    bathTempC,
    trueResistanceOhms: rTrue,
    measuredResistanceOhms: rMeasured,
    recoveredTempC: recoverPt100TempC(rMeasured),
    bridgeBalanceOhms: rBal,
    bridgeVoltageMv: vDiffMv,
    isBridgeBalanced: Math.abs(vDiffMv) <= 0.15,
  };
}

/** Ordinary Least Squares recovery of Pt100 alpha coefficient & 0 °C intercept R0. */
export function regressPt100Alpha(
  trials: Array<{ tempC: number; resistanceOhms: number }>,
): { r0RecoveredOhms: number; slopeOhmsPerC: number; alphaPerC: number; rSquared: number } {
  const clean = trials.filter(
    (p) => Number.isFinite(p.tempC) && Number.isFinite(p.resistanceOhms),
  );
  if (clean.length < 2) {
    return { r0RecoveredOhms: 0, slopeOhmsPerC: 0, alphaPerC: 0, rSquared: 0 };
  }
  const n = clean.length;
  const meanX = clean.reduce((s, p) => s + p.tempC, 0) / n;
  const meanY = clean.reduce((s, p) => s + p.resistanceOhms, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of clean) {
    num += (p.tempC - meanX) * (p.resistanceOhms - meanY);
    den += (p.tempC - meanX) * (p.tempC - meanX);
  }
  if (!Number.isFinite(den) || den <= 1e-12) {
    return { r0RecoveredOhms: 0, slopeOhmsPerC: 0, alphaPerC: 0, rSquared: 0 };
  }
  const slope = num / den;
  const intercept = meanY - slope * meanX;
  const alpha = intercept > 1e-6 ? slope / intercept : 0;
  let ssRes = 0;
  let ssTot = 0;
  for (const p of clean) {
    const pred = intercept + slope * p.tempC;
    ssRes += (p.resistanceOhms - pred) ** 2;
    ssTot += (p.resistanceOhms - meanY) ** 2;
  }
  return {
    r0RecoveredOhms: intercept,
    slopeOhmsPerC: slope,
    alphaPerC: alpha,
    rSquared: ssTot > 1e-12 ? 1 - ssRes / ssTot : 1,
  };
}

// ── AP-05: Hall Effect Semiconductor Crystal & Electromagnet Bench ─────────

export type HallSampleId = 'ge_p' | 'ge_n' | 'inas_n';

export interface HallSampleSpec {
  id: HallSampleId;
  label: string;
  carrierType: 'p-type' | 'n-type';
  carrierDensityM3: number;
  hallCoeffM3PerC: number;
  thicknessMm: number;
}

export const HALL_SAMPLES: Record<HallSampleId, HallSampleSpec> = {
  ge_p: {
    id: 'ge_p',
    label: 'Ge Crystal (p-type)',
    carrierType: 'p-type',
    carrierDensityM3: 1.6e21,
    hallCoeffM3PerC: 1 / (1.6e21 * ELEMENTARY_CHARGE_C),
    thicknessMm: 0.5,
  },
  ge_n: {
    id: 'ge_n',
    label: 'Ge Crystal (n-type)',
    carrierType: 'n-type',
    carrierDensityM3: 2.0e21,
    hallCoeffM3PerC: -1 / (2.0e21 * ELEMENTARY_CHARGE_C),
    thicknessMm: 0.5,
  },
  inas_n: {
    id: 'inas_n',
    label: 'InAs Wafer (n-type High-Sensitivity)',
    carrierType: 'n-type',
    carrierDensityM3: 6.0e21,
    hallCoeffM3PerC: -1 / (6.0e21 * ELEMENTARY_CHARGE_C),
    thicknessMm: 0.4,
  },
};

export interface HallEffectInput {
  sampleId: HallSampleId;
  coilCurrentA: number;
  sampleCurrentMa: number;
  probeOffsetMm?: number;
}

export interface HallEffectResult {
  sample: HallSampleSpec;
  centerFieldTesla: number;
  effectiveFieldTesla: number;
  effectiveFieldGauss: number;
  hallVoltageMv: number;
  dominantCarrierSign: '+' | '-' | '0';
}

export function solveHallEffect(input: HallEffectInput): HallEffectResult {
  const sample = HALL_SAMPLES[input.sampleId];
  const bMaxT = 0.85;
  const kCoilTPerA = 0.125;
  // Soft-iron pole saturation model preserving odd symmetry f(-I) = -f(I)
  const bCenterT = bMaxT * Math.tanh((kCoilTPerA * input.coilCurrentA) / bMaxT);
  const offsetMm = Math.abs(input.probeOffsetMm ?? 0);
  const fringeFactor = 1 / (1 + (offsetMm / 14) ** 2);
  const bEffT = bCenterT * fringeFactor;

  const ixA = input.sampleCurrentMa * 1e-3;
  const tM = sample.thicknessMm * 1e-3;
  const vHallV = (sample.hallCoeffM3PerC * ixA * bEffT) / tM;
  const vHallMv = vHallV * 1000;

  let sign: '+' | '-' | '0' = '0';
  if (Math.abs(vHallMv) > 1e-4) sign = vHallMv > 0 ? '+' : '-';

  return {
    sample,
    centerFieldTesla: bCenterT,
    effectiveFieldTesla: bEffT,
    effectiveFieldGauss: bEffT * 1e4,
    hallVoltageMv: vHallMv,
    dominantCarrierSign: sign,
  };
}

export function regressHallCoefficient(
  trials: Array<{ ixMa: number; bTesla: number; vhMv: number }>,
  thicknessMm: number,
): { recoveredRhM3PerC: number; carrierDensityM3: number; inferredType: 'p-type' | 'n-type' } {
  if (!Number.isFinite(thicknessMm) || thicknessMm <= 0) {
    return { recoveredRhM3PerC: 0, carrierDensityM3: 0, inferredType: 'p-type' };
  }
  const clean = trials.filter(
    (p) => Number.isFinite(p.ixMa) && Number.isFinite(p.bTesla) && Number.isFinite(p.vhMv),
  );
  if (clean.length === 0) {
    return { recoveredRhM3PerC: 0, carrierDensityM3: 0, inferredType: 'p-type' };
  }
  const tM = thicknessMm * 1e-3;
  // Origin-constrained regression: V_H (V) = (R_H / t) * (I_x * B)
  let num = 0;
  let den = 0;
  for (const p of clean) {
    const prod = p.ixMa * 1e-3 * p.bTesla;
    const vhV = p.vhMv * 1e-3;
    num += prod * vhV;
    den += prod * prod;
  }
  if (!Number.isFinite(den) || den <= 1e-24) {
    return { recoveredRhM3PerC: 0, carrierDensityM3: 0, inferredType: 'p-type' };
  }
  const rh = (num / den) * tM;
  const density = Math.abs(rh) > 1e-12 ? 1 / (Math.abs(rh) * ELEMENTARY_CHARGE_C) : 0;
  return {
    recoveredRhM3PerC: rh,
    carrierDensityM3: density,
    inferredType: rh >= 0 ? 'p-type' : 'n-type',
  };
}

// ── AP-06: Ultrasonic Time-of-Flight (TOF) Distance Meter ────────────────

export interface UltrasonicInput {
  reflectorCm: number;
  ambientTempC: number;
  carrierKhz?: number;
  reflectorAngleDeg?: number;
}

export interface UltrasonicResult {
  speedOfSoundMs: number;
  wavelengthMm: number;
  tofUs: number;
  measuredDistanceCm: number;
  echoAmplitude: number;
  echoDetected: boolean;
  blindZoneWarning: boolean;
}

export function airSpeedOfSoundMs(tempC: number): number {
  const tK = Math.max(100, 273.15 + (Number.isFinite(tempC) ? tempC : 20));
  return 331.3 * Math.sqrt(tK / 273.15);
}

export function solveUltrasonic(input: UltrasonicInput): UltrasonicResult {
  const cMs = airSpeedOfSoundMs(input.ambientTempC);
  const khz = Number.isFinite(input.carrierKhz) ? Math.max(1, input.carrierKhz!) : 40;
  const fHz = khz * 1000;
  const safeDistCm = Number.isFinite(input.reflectorCm) ? Math.max(0.5, input.reflectorCm) : 45;
  const distM = safeDistCm * 1e-2;
  const tofUs = ((2 * distM) / cMs) * 1e6;

  // Specular reflection attenuation off tilted reflector plate + atmospheric attenuation
  const angleDeg = Number.isFinite(input.reflectorAngleDeg) ? Math.abs(input.reflectorAngleDeg!) : 0;
  const angleRad = ((angleDeg * 2) * Math.PI) / 180;
  const cosAtten = Math.max(0, Math.cos(angleRad)) ** 2;
  const rangeAtten = Math.exp(-0.0035 * Math.max(0, safeDistCm - 10));
  const echoAmp = Math.max(0, Math.min(1, cosAtten * rangeAtten));
  const blindZoneWarning = safeDistCm < 3.0;
  const echoDetected = !blindZoneWarning && echoAmp >= 0.2;

  return {
    speedOfSoundMs: cMs,
    wavelengthMm: (cMs / fHz) * 1000,
    tofUs,
    measuredDistanceCm: ((tofUs * 1e-6 * cMs) / 2) * 100,
    echoAmplitude: echoAmp,
    echoDetected,
    blindZoneWarning,
  };
}

export interface UltrasonicTraceSample {
  timeUs: number;
  mv: number;
}

/** Generates synthetic TX-burst + RX-echo oscilloscope envelope for plotting. */
export function generateUltrasonicScope(
  input: UltrasonicInput,
  samples = 1400,
  windowMaxUs = 12500,
): UltrasonicTraceSample[] {
  const count = Number.isFinite(samples) ? Math.max(2, Math.floor(samples)) : 1400;
  const winUs = Number.isFinite(windowMaxUs) && windowMaxUs > 100 ? windowMaxUs : 12500;
  const sol = solveUltrasonic(input);
  const out: UltrasonicTraceSample[] = [];
  const fKhz = Number.isFinite(input.carrierKhz) ? Math.max(1, input.carrierKhz!) : 40;
  for (let i = 0; i < count; i++) {
    const tUs = (i / (count - 1)) * winUs;
    // TX excitation burst near 0..450 us
    const txEnv = tUs <= 450 ? Math.exp(-Math.pow((tUs - 160) / 110, 2)) : 0;
    const rxCenter = sol.tofUs;
    const rxEnv =
      sol.echoDetected
        ? sol.echoAmplitude * Math.exp(-Math.pow((tUs - rxCenter) / 140, 2))
        : 0;
    const carrier = Math.cos(2 * Math.PI * (fKhz * 0.001) * tUs);
    const mv = (txEnv * 180 + rxEnv * 165) * carrier;
    out.push({ timeUs: tUs, mv });
  }
  return out;
}

/** OLS speed of sound recovery from Distance d (cm) vs Round-trip TOF (us): 2d = c * t. */
export function regressUltrasonicSpeed(
  trials: Array<{ distanceCm: number; tofUs: number }>,
): { recoveredSpeedMs: number; rSquared: number } {
  const clean = trials.filter((p) => Number.isFinite(p.distanceCm) && Number.isFinite(p.tofUs));
  if (clean.length < 2) return { recoveredSpeedMs: 0, rSquared: 0 };
  const pts = clean.map((t) => ({ x: t.tofUs * 1e-6, y: 2 * t.distanceCm * 1e-2 }));
  const n = pts.length;
  const meanX = pts.reduce((s, p) => s + p.x, 0) / n;
  const meanY = pts.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of pts) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) * (p.x - meanX);
  }
  if (!Number.isFinite(den) || den <= 1e-18) return { recoveredSpeedMs: 0, rSquared: 0 };
  const slope = num / den;
  const intercept = meanY - slope * meanX;
  let ssRes = 0;
  let ssTot = 0;
  for (const p of pts) {
    ssRes += (p.y - (intercept + slope * p.x)) ** 2;
    ssTot += (p.y - meanY) ** 2;
  }
  return {
    recoveredSpeedMs: slope,
    rSquared: ssTot > 1e-12 ? 1 - ssRes / ssTot : 1,
  };
}
