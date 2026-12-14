import type {
  DiodeComponent,
  NPNBJTComponent,
  NMOSFETComponent,
  PhotodiodeComponent,
  ZenerDiodeComponent,
} from './types.js';

/** Thermal voltage kT/q at T = 300.15 K (~25.852 mV). */
export const THERMAL_VOLTAGE_V = 0.02585199;
export const DEVICE_GMIN = 1e-12;
const MAX_EXP_ARG = 40.0;

/**
 * Standard Silicon PIN photodiode spectral responsivity curve (A/W) vs wavelength (nm),
 * modeling realistic college optical-bench photodiode response (drops off near 1100nm bandgap).
 */
const SILICON_RESPONSIVITY_POINTS: Array<[number, number]> = [
  [350, 0.06],
  [405, 0.15],
  [470, 0.26],
  [525, 0.35],
  [590, 0.44],
  [635, 0.49],
  [700, 0.54],
  [850, 0.62],
  [940, 0.58],
  [1050, 0.18],
  [1120, 0.0],
];

export function getPhotodiodeResponsivityAW(wavelengthNm: number | 'dark'): number {
  if (wavelengthNm === 'dark' || !Number.isFinite(wavelengthNm)) return 0;
  const pts = SILICON_RESPONSIVITY_POINTS;
  if (wavelengthNm <= pts[0][0]) return Math.max(0, pts[0][1] * (wavelengthNm / pts[0][0]));
  if (wavelengthNm >= pts[pts.length - 1][0]) return 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [w0, r0] = pts[i];
    const [w1, r1] = pts[i + 1];
    if (wavelengthNm >= w0 && wavelengthNm <= w1) {
      const t = (wavelengthNm - w0) / (w1 - w0);
      return r0 + t * (r1 - r0);
    }
  }
  return 0;
}

/**
 * Smooth C^1 exponential evaluation capped at MAX_EXP_ARG to avoid IEEE-754 Infinity.
 * Returns [exp(arg), d(exp)/d(arg)].
 */
function safeExp(arg: number): [number, number] {
  if (arg <= MAX_EXP_ARG) {
    const e = Math.exp(arg);
    return [e, e];
  }
  const eMax = Math.exp(MAX_EXP_ARG);
  return [eMax * (1 + (arg - MAX_EXP_ARG)), eMax];
}

/**
 * SPICE3f5-style junction voltage step limiter preventing Newton-Raphson exponential blowup.
 */
export function limitJunctionVoltage(
  vNew: number,
  vOld: number,
  vt: number,
  vCrit: number,
): number {
  if (vNew > vCrit && Math.abs(vNew - vOld) > 2 * vt) {
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / vt;
      if (arg > 0) {
        return vOld + vt * Math.log(arg);
      }
      return vCrit;
    }
    return vt * Math.log(Math.max(1e-12, vNew / vt));
  }
  if (vNew < -5 && vNew - vOld < -5) {
    return vOld <= -3.0 ? vNew : Math.max(-3.5, vNew);
  }
  return vNew;
}

/**
 * Dual-sided PN + Zener breakdown voltage limiter guarding both forward (+vCrit)
 * and Zener reverse breakdown (-vZener).
 */
export function limitZenerVoltage(
  vNew: number,
  vOld: number,
  vt: number,
  vCrit: number,
  vZener: number,
): number {
  let limited = limitJunctionVoltage(vNew, vOld, vt, vCrit);
  // Mirror pnjlim in reverse breakdown around -vZener
  const vRevCrit = -vZener + 0.1;
  if (limited < vRevCrit && Math.abs(limited - vOld) > 2 * vt) {
    if (vOld < -vZener + 0.5) {
      const dv = vOld - limited;
      const arg = 1 + dv / vt;
      if (arg > 0) {
        return vOld - vt * Math.log(arg);
      }
      return -vZener;
    }
    return -vZener + 0.2;
  }
  return limited;
}

export interface TwoTerminalCompanion {
  currentA: number;
  conductanceS: number;
  /** Norton equivalent current source I_eq = I - G * V stamped anode -> cathode. */
  iEqA: number;
  region: 'FORWARD' | 'REVERSE' | 'BREAKDOWN' | 'PHOTOCURRENT';
}

export function evaluateDiode(comp: DiodeComponent, vd: number): TwoTerminalCompanion {
  const isat = comp.saturationCurrentA ?? 1e-12;
  const n = comp.idealityN ?? 1.5;
  const nVt = n * THERMAL_VOLTAGE_V;
  const [e, de] = safeExp(vd / nVt);
  const currentA = isat * (e - 1) + DEVICE_GMIN * vd;
  const conductanceS = (isat / nVt) * de + DEVICE_GMIN;
  return {
    currentA,
    conductanceS,
    iEqA: currentA - conductanceS * vd,
    region: vd >= 0.35 ? 'FORWARD' : 'REVERSE',
  };
}

/**
 * Evaluates intrinsic Zener junction (without series Rz, or with Rz stamped cleanly if modeled).
 * Calibrated so reverse knee hits I = -kneeCurrentA at Vd = -(zenerVoltageV - kneeCurrentA * Rz).
 */
export function evaluateZenerJunction(comp: ZenerDiodeComponent, vdInt: number): TwoTerminalCompanion {
  const isat = comp.saturationCurrentA ?? 1e-12;
  const n = comp.idealityN ?? 1.5;
  const nVt = n * THERMAL_VOLTAGE_V;
  const rz = comp.zenerResistanceOhms ?? 5.0;
  const iKnee = comp.kneeCurrentA ?? 5e-3;
  const vz0 = Math.max(0.5, comp.zenerVoltageV - iKnee * rz);

  const [eF, deF] = safeExp(vdInt / nVt);
  const iFwd = isat * (eF - 1);
  const gFwd = (isat / nVt) * deF;

  // Smooth breakdown exponential anchored at (-vz0, -iKnee)
  const nBv = 1.5;
  const nBvVt = nBv * THERMAL_VOLTAGE_V;
  const [eR, deR] = safeExp(-(vdInt + vz0) / nBvVt);
  const iRev = -iKnee * eR;
  const gRev = (iKnee / nBvVt) * deR;

  const currentA = iFwd + iRev + DEVICE_GMIN * vdInt;
  const conductanceS = gFwd + gRev + DEVICE_GMIN;
  return {
    currentA,
    conductanceS,
    iEqA: currentA - conductanceS * vdInt,
    region: vdInt <= -vz0 + 0.15 ? 'BREAKDOWN' : vdInt >= 0.35 ? 'FORWARD' : 'REVERSE',
  };
}

export function evaluatePhotodiode(comp: PhotodiodeComponent, vdInt: number): TwoTerminalCompanion {
  const isat = comp.saturationCurrentA ?? 5e-9; // 5 nA realistic silicon dark saturation
  const n = comp.idealityN ?? 1.4;
  const nVt = n * THERMAL_VOLTAGE_V;
  const rShunt = comp.shuntResistanceOhms ?? 5e7; // 50 MOhm shunt
  const areaCm2 = comp.activeAreaCm2 ?? 0.04;
  const respAW = getPhotodiodeResponsivityAW(comp.wavelengthNm);
  // 1 mW/cm^2 * cm^2 = 1e-3 W optical power
  const opticalPowerW = Math.max(0, comp.irradianceMwCm2) * 1e-3 * areaCm2;
  const iPhotoA = respAW * opticalPowerW;

  const [e, de] = safeExp(vdInt / nVt);
  const currentA = isat * (e - 1) - iPhotoA + vdInt / rShunt + DEVICE_GMIN * vdInt;
  const conductanceS = (isat / nVt) * de + 1 / rShunt + DEVICE_GMIN;

  let region: TwoTerminalCompanion['region'] = 'REVERSE';
  if (iPhotoA > 1e-9 && vdInt < 0.4) region = 'PHOTOCURRENT';
  else if (vdInt >= 0.35) region = 'FORWARD';

  return {
    currentA,
    conductanceS,
    iEqA: currentA - conductanceS * vdInt,
    region,
  };
}

export interface BjtCompanion {
  /** Current entering Collector (A). */
  iC: number;
  /** Current entering Base (A). */
  iB: number;
  /** Current leaving Emitter (A). (Always iB + iC = iE). */
  iE: number;
  gBe: number;
  gBc: number;
  gM: number;
  gO: number;
  /** Linearized Norton terms at C, B, E (leaving terminal into device minus linearized G*V). */
  iEqC: number;
  iEqB: number;
  iEqE: number;
  region: 'CUTOFF' | 'ACTIVE' | 'SATURATION' | 'REVERSE_ACTIVE';
}

/**
 * Coupled Ebers-Moll NPN BJT companion model with exact KCL conservation (iB + iC === iE).
 */
export function evaluateNpnBjt(comp: NPNBJTComponent, vbe: number, vbc: number): BjtCompanion {
  const isat = comp.saturationCurrentA ?? 1e-14;
  const betaF = comp.betaF ?? 100;
  const betaR = comp.betaR ?? 2;
  const vaf = comp.earlyVoltageV ?? 100;
  const vt = THERMAL_VOLTAGE_V;

  const [eBe, deBe] = safeExp(vbe / vt);
  const [eBc, deBc] = safeExp(vbc / vt);

  const iCc = isat * (eBe - 1);
  const gCc = (isat / vt) * deBe;

  const iEc = isat * (eBc - 1);
  const gEc = (isat / vt) * deBc;

  const vce = vbe - vbc;
  // Smooth Early modulation factor clamped >= 0.5 for reverse sanity
  const rawEarly = 1 + vce / vaf;
  const earlyFactor = rawEarly > 0.5 ? rawEarly : 0.5;
  const dEarlyDvce = rawEarly > 0.5 ? 1 / vaf : 0;

  const iCt = (iCc - iEc) * earlyFactor;
  const dIctDvbe = gCc * earlyFactor + (iCc - iEc) * dEarlyDvce;
  const dIctDvbc = -gEc * earlyFactor - (iCc - iEc) * dEarlyDvce;

  const iBeDiode = iCc / betaF + DEVICE_GMIN * vbe;
  const gBe = gCc / betaF + DEVICE_GMIN;

  const iBcDiode = iEc / betaR + DEVICE_GMIN * vbc;
  const gBc = gEc / betaR + DEVICE_GMIN;

  const iC = iCt - iBcDiode;
  const iB = iBeDiode + iBcDiode;
  const iE = iCt + iBeDiode; // Notice iB + iC === iE identically!

  // Partials wrt nodal voltages:
  // dIc/dVbe = dIctDvbe, dIc/dVbc = dIctDvbc - gBc
  // dIe/dVbe = dIctDvbe + gBe, dIe/dVbc = dIctDvbc
  const dIcDvbe = dIctDvbe;
  const dIcDvbc = dIctDvbc - gBc;
  const dIeDvbe = dIctDvbe + gBe;
  const dIeDvbc = dIctDvbc;

  const iEqC = iC - (dIcDvbe * vbe + dIcDvbc * vbc);
  const iEqB = iB - (gBe * vbe + gBc * vbc);
  const iEqE = iE - (dIeDvbe * vbe + dIeDvbc * vbc);

  let region: BjtCompanion['region'] = 'CUTOFF';
  if (vbe > 0.45 && vbc > 0.4) region = 'SATURATION';
  else if (vbe > 0.45) region = 'ACTIVE';
  else if (vbc > 0.45) region = 'REVERSE_ACTIVE';

  return {
    iC,
    iB,
    iE,
    gBe,
    gBc,
    gM: dIctDvbe,
    gO: -dIctDvbc,
    iEqC,
    iEqB,
    iEqE,
    region,
  };
}

export interface MosfetCompanion {
  iD: number;
  gM: number;
  gDs: number;
  iEqD: number;
  region: 'CUTOFF' | 'TRIODE' | 'SATURATION';
}

/**
 * Shichman-Hodges N-Channel MOSFET model (Drain, Gate, Source).
 */
export function evaluateNmos(comp: NMOSFETComponent, vgsRaw: number, vdsRaw: number): MosfetCompanion {
  const vth = comp.thresholdV ?? 1.8;
  const kN = comp.kN ?? 0.02;
  const lambda = comp.lambda ?? 0.02;

  // Handle inverted Vds cleanly by symmetry if negative
  const inverted = vdsRaw < 0;
  const vds = Math.abs(vdsRaw);
  const vgs = inverted ? vgsRaw - vdsRaw : vgsRaw;

  let id = 0;
  let gm = 0;
  let gds = DEVICE_GMIN;
  let region: MosfetCompanion['region'] = 'CUTOFF';

  const vov = vgs - vth;
  if (vov <= 0) {
    region = 'CUTOFF';
    id = DEVICE_GMIN * vds;
  } else if (vds < vov) {
    region = 'TRIODE';
    const mod = 1 + lambda * vds;
    const base = kN * (vov * vds - 0.5 * vds * vds);
    id = base * mod + DEVICE_GMIN * vds;
    gm = kN * vds * mod;
    gds = kN * (vov - vds) * mod + base * lambda + DEVICE_GMIN;
  } else {
    region = 'SATURATION';
    const mod = 1 + lambda * vds;
    const base = 0.5 * kN * vov * vov;
    id = base * mod + DEVICE_GMIN * vds;
    gm = kN * vov * mod;
    gds = base * lambda + DEVICE_GMIN;
  }

  const signedId = inverted ? -id : id;
  const signedGm = inverted ? -gm : gm;
  // By chain rule when vdsRaw < 0: vgs = vgsRaw - vdsRaw, vds = -vdsRaw,
  // so d(signedId)/d(vdsRaw) = -(-gm - gds) = gm + gds.
  const signedGds = inverted ? gm + gds : gds;
  const iEqD = signedId - (signedGm * vgsRaw + signedGds * vdsRaw);
  return { iD: signedId, gM: signedGm, gDs: signedGds, iEqD, region };
}
