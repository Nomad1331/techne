import { solveACPhasor, cAbs, cSub } from './ac_phasor.js';

export type TransformerTestMode = 'OC' | 'SC' | 'LOAD';

export interface TransformerBenchInput {
  mode: TransformerTestMode;
  /** Variac primary input RMS voltage (V). Typical: 230V for OC/LOAD, 12-20V for SC. */
  variacVoltageV: number;
  frequencyHz: number;
  /** Secondary resistive load (Ohms) applied in LOAD mode. */
  loadResistanceOhms: number;
  /** Optional secondary inductive load (H) applied in LOAD mode. */
  loadInductanceH?: number;
  /** True when the transformer secondary jumper / test switch matches the selected test mode. */
  primaryPatched?: boolean;
  secondaryPatched?: boolean;
  transformer?: {
    turnsRatio?: number;
    r1Ohms?: number;
    l1Henries?: number;
    r2Ohms?: number;
    l2Henries?: number;
    rcOhms?: number;
    lmHenries?: number;
    ratedKvaVA?: number;
    ratedV1V?: number;
  };
}

export interface TransformerBenchResult {
  converged: boolean;
  mode: TransformerTestMode;
  v1V: number;
  v2V: number;
  i1A: number;
  i2A: number;
  pInputW: number;
  pCoreW: number;
  pCopperW: number;
  pOutputW: number;
  powerFactor: number;
  efficiencyPct: number;
  regulationPct: number;
}

export function solveTransformerBench(input: TransformerBenchInput): TransformerBenchResult {
  const xfrm = {
    turnsRatio: input.transformer?.turnsRatio ?? 2,
    r1Ohms: input.transformer?.r1Ohms ?? 1.2,
    l1Henries: input.transformer?.l1Henries ?? 4e-3,
    r2Ohms: input.transformer?.r2Ohms ?? 0.3,
    l2Henries: input.transformer?.l2Henries ?? 1e-3,
    rcOhms: input.transformer?.rcOhms ?? 850,
    lmHenries: input.transformer?.lmHenries ?? 1.8,
  };

  if (input.primaryPatched === false) {
    return {
      converged: true,
      mode: input.mode,
      v1V: 0,
      v2V: 0,
      i1A: 0,
      i2A: 0,
      pInputW: 0,
      pCoreW: 0,
      pCopperW: 0,
      pOutputW: 0,
      powerFactor: 1,
      efficiencyPct: 0,
      regulationPct: 0,
    };
  }

  const elements: Parameters<typeof solveACPhasor>[0]['elements'] = [
    { id: 'VARIAC', kind: 'ac_voltage_source', pins: ['NET:P1', 'NET:0'], rmsV: Math.max(0, input.variacVoltageV) },
    {
      id: 'TX1',
      kind: 'transformer_t',
      pins: ['NET:P1', 'NET:0', 'NET:S1', 'NET:S2'],
      turnsRatio: xfrm.turnsRatio,
      r1Ohms: xfrm.r1Ohms,
      l1Henries: xfrm.l1Henries,
      r2Ohms: xfrm.r2Ohms,
      l2Henries: xfrm.l2Henries,
      rcOhms: xfrm.rcOhms,
      lmHenries: xfrm.lmHenries,
    },
    // Anchor secondary S2 cleanly to earth reference (high impedance return for OC, solid in SC/Load)
    {
      id: 'S2_EARTH',
      kind: 'resistor',
      pins: ['NET:S2', 'NET:0'],
      resistanceOhms: input.mode === 'OC' ? 1e9 : 1e-4,
    },
  ];

  const secConnected = input.secondaryPatched !== false;
  if (input.mode === 'SC' && secConnected) {
    elements.push({ id: 'SEC_LOAD', kind: 'switch', pins: ['NET:S1', 'NET:S2'], closed: true });
  } else if (input.mode === 'LOAD' && secConnected) {
    const omega = 2 * Math.PI * Math.max(1e-3, input.frequencyHz);
    elements.push({
      id: 'SEC_LOAD',
      kind: 'impedance',
      pins: ['NET:S1', 'NET:S2'],
      resistanceOhms: Math.max(0.2, input.loadResistanceOhms),
      reactanceOhms: omega * (input.loadInductanceH ?? 0),
    });
  }

  const sol = solveACPhasor({
    frequencyHz: Math.max(1, input.frequencyHz),
    referenceNode: 'NET:0',
    elements,
  });

  const omega = 2 * Math.PI * Math.max(1, input.frequencyHz);
  const v1Ph = sol.terminalVoltages['NET:P1'] ?? { re: 0, im: 0, mag: 0, phaseDeg: 0 };
  const vS1 = sol.terminalVoltages['NET:S1'] ?? { re: 0, im: 0, mag: 0, phaseDeg: 0 };
  const vS2 = sol.terminalVoltages['NET:S2'] ?? { re: 0, im: 0, mag: 0, phaseDeg: 0 };
  const v2V = cAbs(cSub(vS1, vS2));

  const i1Ph = sol.branchCurrents['TX1:primary'] ?? { re: 0, im: 0, mag: 0, phaseDeg: 0 };
  const i2Ph = sol.branchCurrents['TX1:secondary'] ?? { re: 0, im: 0, mag: 0, phaseDeg: 0 };
  const pInputW = Math.max(0, -(sol.branchPowers.VARIAC?.pWatts ?? 0));
  const pf = Math.min(1, Math.max(0, Math.abs(sol.branchPowers.VARIAC?.pf ?? 1)));

  // Evaluate core loss across the true post-Z1 core branch voltage (V_core = V_1 - I_1 * Z_1)
  const x1Ohms = omega * xfrm.l1Henries;
  const vCoreRe = v1Ph.re - (i1Ph.re * xfrm.r1Ohms - i1Ph.im * x1Ohms);
  const vCoreIm = v1Ph.im - (i1Ph.re * x1Ohms + i1Ph.im * xfrm.r1Ohms);
  const vCoreMagSq = vCoreRe * vCoreRe + vCoreIm * vCoreIm;
  const pCoreW = Number.isFinite(xfrm.rcOhms) ? vCoreMagSq / xfrm.rcOhms : 0;
  const pCopperW = i1Ph.mag * i1Ph.mag * xfrm.r1Ohms + i2Ph.mag * i2Ph.mag * xfrm.r2Ohms;
  const pOutputW =
    input.mode === 'LOAD' && secConnected ? Math.max(0, sol.branchPowers.SEC_LOAD?.pWatts ?? 0) : 0;

  const efficiencyPct = pInputW > 1e-6 && input.mode === 'LOAD' ? (pOutputW / pInputW) * 100 : 0;
  const v2NoLoad = v1Ph.mag / xfrm.turnsRatio;
  const regulationPct =
    v2NoLoad > 1e-6 && input.mode === 'LOAD' ? ((v2NoLoad - v2V) / v2NoLoad) * 100 : 0;

  return {
    converged: sol.converged,
    mode: input.mode,
    v1V: v1Ph.mag,
    v2V,
    i1A: i1Ph.mag,
    i2A: i2Ph.mag,
    pInputW,
    pCoreW,
    pCopperW,
    pOutputW,
    powerFactor: pf,
    efficiencyPct,
    regulationPct,
  };
}

export function estimateEfficiencyFromOCSC(params: {
  ratedVa: number;
  w0CoreW: number;
  wScFullLoadW: number;
  loadFraction: number;
  powerFactor: number;
}): number {
  const x = Math.max(0, params.loadFraction);
  const pf = Math.max(0, Math.min(1, params.powerFactor));
  const pOut = x * params.ratedVa * pf;
  const losses = params.w0CoreW + x * x * params.wScFullLoadW;
  return pOut + losses > 1e-9 ? (pOut / (pOut + losses)) * 100 : 0;
}

export type DCMachineMode = 'MOTOR' | 'GENERATOR';

export interface DCMachineInput {
  mode: DCMachineMode;
  supplyVoltageV: number;
  armatureRheostatOhms: number;
  fieldRheostatOhms: number;
  /** External mechanical shaft torque (N·m) in MOTOR mode. */
  loadTorqueNm: number;
  /** External mechanical prime-mover speed (RPM) in GENERATOR mode. */
  primeMoverRpm: number;
  /** External electrical load (Ohms) connected across Generator armature terminals. */
  generatorLoadOhms: number;
  /** Fault switch simulating accidental open-field circuit under energized DC supply! */
  fieldOpenFault?: boolean;
  /** Rated separate DC machine field voltage (used for excitation when Motor Va is varied). */
  fieldSupplyV?: number;
}

export interface DCMachineResult {
  mode: DCMachineMode;
  speedRpm: number;
  omegaRadS: number;
  armatureCurrentA: number;
  fieldCurrentA: number;
  fluxNormalized: number;
  backEmfOrEgV: number;
  terminalVoltageV: number;
  electromagneticTorqueNm: number;
  electricalInputPowerW: number;
  mechanicalOutputPowerW: number;
  copperLossW: number;
  efficiencyPct: number;
  fieldRunawayWarning: boolean;
}

export function solveDCMachine(input: DCMachineInput): DCMachineResult {
  const rArmInt = 1.2;
  const rFieldInt = 180;
  const rArmTot = rArmInt + Math.max(0, input.armatureRheostatOhms);
  const rFieldTot = rFieldInt + Math.max(0, input.fieldRheostatOhms);
  const bDamp = 0.012; // Windage & bearing viscous damping N·m/(rad/s)
  const kMax = 1.32; // V·s/rad (N·m/A) at rated excitation (~1.22 A -> ~1590 RPM at 220 V)

  const vSupply = Math.max(0, input.supplyVoltageV);
  const vField = input.fieldSupplyV ?? (input.mode === 'MOTOR' ? Math.max(vSupply, 0) : 220);

  const iField = input.fieldOpenFault ? 0 : vField / rFieldTot;
  // Soft saturation magnetization + tiny residual flux (2.5%) when field circuit opens!
  const fluxNorm = input.fieldOpenFault
    ? 0.025
    : Math.max(0.025, Math.tanh(1.15 * (iField / 1.0)) / Math.tanh(1.15));
  const kPhi = kMax * fluxNorm;

  if (input.mode === 'MOTOR') {
    const torqueLoad = Math.max(0, input.loadTorqueNm);
    const denom = (kPhi * kPhi) / rArmTot + bDamp;
    const numer = Math.max(0, (kPhi * vSupply) / rArmTot - torqueLoad);
    const omegaRadS = denom > 1e-9 ? numer / denom : 0;
    const speedRpm = (omegaRadS * 60) / (2 * Math.PI);
    const backEmfV = kPhi * omegaRadS;
    const iArm = (vSupply - backEmfV) / rArmTot;
    const emTorqueNm = kPhi * iArm;
    const copperLossW = iArm * iArm * rArmTot + iField * iField * rFieldTot;
    const electricalInputPowerW = vSupply * iArm + vField * iField;
    const mechanicalOutputPowerW = torqueLoad * omegaRadS;
    const efficiencyPct =
      electricalInputPowerW > 1e-6 ? (mechanicalOutputPowerW / electricalInputPowerW) * 100 : 0;
    const fieldRunawayWarning =
      Boolean(input.fieldOpenFault || iField < 0.08) && vSupply > 25 && speedRpm > 3000;

    return {
      mode: 'MOTOR',
      speedRpm,
      omegaRadS,
      armatureCurrentA: iArm,
      fieldCurrentA: iField,
      fluxNormalized: fluxNorm,
      backEmfOrEgV: backEmfV,
      terminalVoltageV: vSupply,
      electromagneticTorqueNm: emTorqueNm,
      electricalInputPowerW,
      mechanicalOutputPowerW,
      copperLossW,
      efficiencyPct,
      fieldRunawayWarning,
    };
  }

  // GENERATOR mode: driven by primeMoverRpm supplying external resistive load R_L
  const speedRpm = Math.max(0, input.primeMoverRpm);
  const omegaRadS = (speedRpm * 2 * Math.PI) / 60;
  const eGenV = kPhi * omegaRadS;
  const rLoad = Math.max(1, input.generatorLoadOhms);
  const iArm = eGenV / (rArmTot + rLoad);
  const vTerm = iArm * rLoad;
  const emTorqueNm = kPhi * iArm;
  const mechInW = (emTorqueNm + bDamp * omegaRadS) * omegaRadS;
  const elecOutW = vTerm * iArm;
  const copperLossW = iArm * iArm * rArmTot + iField * iField * rFieldTot;
  const efficiencyPct = mechInW + vField * iField > 1e-6 ? (elecOutW / (mechInW + vField * iField)) * 100 : 0;

  return {
    mode: 'GENERATOR',
    speedRpm,
    omegaRadS,
    armatureCurrentA: iArm,
    fieldCurrentA: iField,
    fluxNormalized: fluxNorm,
    backEmfOrEgV: eGenV,
    terminalVoltageV: vTerm,
    electromagneticTorqueNm: emTorqueNm,
    electricalInputPowerW: elecOutW,
    mechanicalOutputPowerW: mechInW,
    copperLossW,
    efficiencyPct,
    fieldRunawayWarning: false,
  };
}

export interface BridgeCrossCheckResult {
  vAAnalyticalV: number;
  vBAnalyticalV: number;
  vBridgeABV: number;
  iLoadAnalyticalA: number;
  theveninVthV: number;
  theveninRthOhms: number;
}

/**
 * Exact closed-form nodal / Thevenin verification of a 4-arm DC bridge + load RL (`BEEE-11*`):
 *   Node A connects R1 to VCC (+Vs) and R2 to GND, plus RL to Node B.
 *   Node B connects R3 to VCC (+Vs) and R4 to GND, plus RL from Node A.
 */
export function solveBridgeCrossCheck(params: {
  vsV: number;
  r1Ohms: number;
  r2Ohms: number;
  r3Ohms: number;
  r4Ohms: number;
  rlOhms: number | null;
}): BridgeCrossCheckResult {
  const { vsV, r1Ohms, r2Ohms, r3Ohms, r4Ohms, rlOhms } = params;
  const g1 = 1 / Math.max(1e-9, r1Ohms);
  const g2 = 1 / Math.max(1e-9, r2Ohms);
  const g3 = 1 / Math.max(1e-9, r3Ohms);
  const g4 = 1 / Math.max(1e-9, r4Ohms);
  const gL = rlOhms !== null && rlOhms > 0 ? 1 / rlOhms : 0;

  // Open-circuit Thevenin across A-B
  const vAoc = vsV * (r2Ohms / (r1Ohms + r2Ohms));
  const vBoc = vsV * (r4Ohms / (r3Ohms + r4Ohms));
  const theveninVthV = vAoc - vBoc;
  const theveninRthOhms = (r1Ohms * r2Ohms) / (r1Ohms + r2Ohms) + (r3Ohms * r4Ohms) / (r3Ohms + r4Ohms);

  // 2x2 Nodal Matrix [ (g1+g2+gL), -gL ; -gL, (g3+g4+gL) ] [VA; VB] = [g1*Vs; g3*Vs]
  const a11 = g1 + g2 + gL;
  const a22 = g3 + g4 + gL;
  const det = a11 * a22 - gL * gL;
  const vAAnalyticalV = (a22 * g1 * vsV + gL * g3 * vsV) / det;
  const vBAnalyticalV = (a11 * g3 * vsV + gL * g1 * vsV) / det;
  const vBridgeABV = vAAnalyticalV - vBAnalyticalV;
  const iLoadAnalyticalA = rlOhms !== null && rlOhms > 0 ? vBridgeABV / rlOhms : 0;

  return {
    vAAnalyticalV,
    vBAnalyticalV,
    vBridgeABV,
    iLoadAnalyticalA,
    theveninVthV,
    theveninRthOhms,
  };
}
