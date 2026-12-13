import { createDefaultBenchRegistry } from './breadboard.js';
import type { JumperWire, NetId, TerminalRef } from './types.js';

export interface Complex {
  re: number;
  im: number;
}

export interface ComplexPhasor extends Complex {
  mag: number;
  phaseDeg: number;
}

export interface BranchACPower {
  /** Active power absorbed (W). Negative when supplying net real power. */
  pWatts: number;
  /** Reactive power absorbed (VAR). */
  qVar: number;
  /** Apparent power |S| (VA). */
  sVa: number;
  /** Power factor cos(phi) in [-1, 1]. */
  pf: number;
}

export type ACElement =
  | { id: string; kind: 'resistor'; pins: [TerminalRef, TerminalRef]; resistanceOhms: number }
  | { id: string; kind: 'capacitor'; pins: [TerminalRef, TerminalRef]; capacitanceF: number }
  | {
      id: string;
      kind: 'inductor';
      pins: [TerminalRef, TerminalRef];
      inductanceH: number;
      seriesResistanceOhms?: number;
    }
  | { id: string; kind: 'impedance'; pins: [TerminalRef, TerminalRef]; resistanceOhms: number; reactanceOhms: number }
  | { id: string; kind: 'switch'; pins: [TerminalRef, TerminalRef]; closed: boolean }
  | {
      id: string;
      kind: 'ac_voltage_source';
      /** [pos, neg] */
      pins: [TerminalRef, TerminalRef];
      rmsV: number;
      phaseDeg?: number;
      internalResistanceOhms?: number;
    }
  | {
      id: string;
      kind: 'ac_current_source';
      /** Current leaves external circuit into pins[0] and exits into circuit at pins[1]. */
      pins: [TerminalRef, TerminalRef];
      rmsA: number;
      phaseDeg?: number;
    }
  | {
      id: string;
      kind: 'transformer_t';
      /** [primary+, primary-, secondary+, secondary-] */
      pins: [TerminalRef, TerminalRef, TerminalRef, TerminalRef];
      /** Primary-to-secondary voltage ratio a = N1 / N2. */
      turnsRatio: number;
      /** Primary winding copper resistance R1 (Ohms). */
      r1Ohms: number;
      /** Primary leakage inductance L1 (H). */
      l1Henries: number;
      /** Secondary winding resistance R2 referred to secondary side (Ohms). */
      r2Ohms: number;
      /** Secondary leakage inductance L2 referred to secondary side (H). */
      l2Henries: number;
      /** Core-loss shunt resistance Rc on primary core node (Ohms). */
      rcOhms: number;
      /** Magnetizing shunt inductance Lm on primary core node (H). */
      lmHenries: number;
    };

export interface ACPhasorInput {
  frequencyHz: number;
  elements: ACElement[];
  wires?: JumperWire[];
  referenceNode?: TerminalRef;
}

export interface ACPhasorSolution {
  converged: boolean;
  frequencyHz: number;
  omegaRadS: number;
  nodeVoltages: Record<NetId, ComplexPhasor>;
  terminalVoltages: Record<TerminalRef, ComplexPhasor>;
  branchCurrents: Record<string, ComplexPhasor>;
  branchPowers: Record<string, BranchACPower>;
  totalActivePowerAbsorbedW: number;
  totalReactivePowerAbsorbedVar: number;
  powerBalanceErrorVa: number;
  diagnostics: string[];
}

export const C_ZERO: Complex = { re: 0, im: 0 };

export function c(re: number, im = 0): Complex {
  return { re, im };
}

export function cPolar(mag: number, phaseDeg: number): Complex {
  const rad = (phaseDeg * Math.PI) / 180;
  return { re: mag * Math.cos(rad), im: mag * Math.sin(rad) };
}

export function cAdd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a: Complex, b: Complex): Complex {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

export function cConj(a: Complex): Complex {
  return { re: a.re, im: -a.im };
}

export function cAbs(a: Complex): number {
  return Math.hypot(a.re, a.im);
}

export function cArgDeg(a: Complex): number {
  if (a.re === 0 && a.im === 0) return 0;
  return (Math.atan2(a.im, a.re) * 180) / Math.PI;
}

export function toPhasor(z: Complex): ComplexPhasor {
  return { re: z.re, im: z.im, mag: cAbs(z), phaseDeg: cArgDeg(z) };
}

export function cDiv(a: Complex, b: Complex): Complex {
  const denom = b.re * b.re + b.im * b.im;
  if (denom === 0) {
    throw new Error('Complex division by zero');
  }
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
}

/**
 * Dense Gaussian elimination with partial pivoting over C^n.
 */
export function solveComplexLinearSystem(A: Complex[][], b: Complex[]): Complex[] {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row) => row.map((v) => ({ re: v.re, im: v.im })));
  const rhs = b.map((v) => ({ re: v.re, im: v.im }));

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxMag = cAbs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const m = cAbs(M[r][col]);
      if (m > maxMag) {
        maxMag = m;
        pivotRow = r;
      }
    }
    if (maxMag < 1e-14) {
      throw new Error(`Singular complex admittance matrix at row ${col}`);
    }
    if (pivotRow !== col) {
      [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
      [rhs[col], rhs[pivotRow]] = [rhs[pivotRow], rhs[col]];
    }

    const piv = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = cDiv(M[r][col], piv);
      if (factor.re === 0 && factor.im === 0) continue;
      for (let k = col; k < n; k++) {
        M[r][k] = cSub(M[r][k], cMul(factor, M[col][k]));
      }
      rhs[r] = cSub(rhs[r], cMul(factor, rhs[col]));
    }
  }

  const x = new Array<Complex>(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = rhs[i];
    for (let k = i + 1; k < n; k++) {
      sum = cSub(sum, cMul(M[i][k], x[k]));
    }
    x[i] = cDiv(sum, M[i][i]);
  }
  return x;
}

class UnionFind {
  private readonly p = new Map<string, string>();
  find(x: string): string {
    if (!this.p.has(x)) this.p.set(x, x);
    let r = x;
    while (this.p.get(r) !== r) r = this.p.get(r)!;
    let cur = x;
    while (cur !== r) {
      const nxt = this.p.get(cur)!;
      this.p.set(cur, r);
      cur = nxt;
    }
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      if (ra <= rb) this.p.set(rb, ra);
      else this.p.set(ra, rb);
    }
  }
}

function resolvePinKey(ref: TerminalRef, registry: ReturnType<typeof createDefaultBenchRegistry>): string {
  if (registry.has(ref)) return `EXT:${ref}`;
  if (ref.startsWith('NET:')) return `ABS:${ref.slice(4).trim()}`;
  return `RAW:${ref.trim().toUpperCase()}`;
}

export function solveACPhasor(input: ACPhasorInput): ACPhasorSolution {
  const omega = 2 * Math.PI * Math.max(1e-6, input.frequencyHz);
  const registry = createDefaultBenchRegistry();
  const uf = new UnionFind();
  const diagnostics: string[] = [];

  for (const w of input.wires ?? []) {
    const ka = resolvePinKey(w.from, registry);
    const kb = resolvePinKey(w.to, registry);
    uf.union(ka, kb);
  }

  const pinNetMap = new Map<string, string>();
  for (const el of input.elements) {
    for (const pin of el.pins) {
      const k = resolvePinKey(pin, registry);
      uf.find(k);
    }
  }

  const rootToNet = new Map<string, NetId>();
  let netCounter = 0;
  const assignNet = (pin: TerminalRef): NetId => {
    const root = uf.find(resolvePinKey(pin, registry));
    let id = rootToNet.get(root);
    if (!id) {
      id = `N${++netCounter}`;
      rootToNet.set(root, id);
    }
    pinNetMap.set(pin, id);
    return id;
  };

  for (const el of input.elements) {
    for (const p of el.pins) assignNet(p);
  }
  if (input.referenceNode) assignNet(input.referenceNode);

  // Pick reference ground deterministically: explicit referenceNode > NET:0/GND > first source negative > N1
  let refNet: NetId | null = null;
  if (input.referenceNode && pinNetMap.has(input.referenceNode)) {
    refNet = pinNetMap.get(input.referenceNode)!;
  }
  if (!refNet) {
    for (const candidate of ['NET:0', 'NET:GND', 'NET:N', 'PHY8240D:CH1-']) {
      if (pinNetMap.has(candidate)) {
        refNet = pinNetMap.get(candidate)!;
        break;
      }
    }
  }
  if (!refNet) {
    const firstV = input.elements.find((e) => e.kind === 'ac_voltage_source');
    if (firstV) refNet = pinNetMap.get(firstV.pins[1])!;
  }
  if (!refNet && netCounter > 0) refNet = 'N1';

  const allNets = new Set<NetId>(rootToNet.values());
  // Internal transformer auxiliary nodes (corePos & secInt)
  const xfrmInternals = new Map<string, { coreNet: NetId; secIntNet: NetId }>();
  for (const el of input.elements) {
    if (el.kind === 'transformer_t') {
      const coreNet = `__xfrm_${el.id}_core`;
      const secIntNet = `__xfrm_${el.id}_sec`;
      allNets.add(coreNet);
      allNets.add(secIntNet);
      xfrmInternals.set(el.id, { coreNet, secIntNet });
    }
  }

  const netToIdx = new Map<NetId, number>();
  let nNodes = 0;
  for (const net of allNets) {
    if (net === refNet) netToIdx.set(net, -1);
    else netToIdx.set(net, nNodes++);
  }

  // Count MNA auxiliary current unknowns (voltage sources & transformer ideal windings)
  const vAux = new Map<string, number>();
  const xAux = new Map<string, number>();
  let nAux = 0;
  for (const el of input.elements) {
    if (el.kind === 'ac_voltage_source' && !(el.internalResistanceOhms && el.internalResistanceOhms > 0)) {
      vAux.set(el.id, nNodes + nAux++);
    } else if (el.kind === 'transformer_t') {
      xAux.set(el.id, nNodes + nAux++);
    }
  }

  const dim = nNodes + nAux;
  const A: Complex[][] = Array.from({ length: dim }, () =>
    Array.from({ length: dim }, () => ({ re: 0, im: 0 })),
  );
  const b: Complex[] = Array.from({ length: dim }, () => ({ re: 0, im: 0 }));

  const addMat = (r: number, col: number, val: Complex) => {
    if (r < 0 || col < 0) return;
    A[r][col] = cAdd(A[r][col], val);
  };
  const addRhs = (r: number, val: Complex) => {
    if (r < 0) return;
    b[r] = cAdd(b[r], val);
  };
  const stampAdmittance = (nA: NetId, nB: NetId, y: Complex) => {
    const ia = netToIdx.get(nA) ?? -1;
    const ib = netToIdx.get(nB) ?? -1;
    addMat(ia, ia, y);
    addMat(ib, ib, y);
    addMat(ia, ib, c(-y.re, -y.im));
    addMat(ib, ia, c(-y.re, -y.im));
  };

  // Tiny Gmin across every unknown node preventing singular floating sub-nodes
  for (let i = 0; i < nNodes; i++) addMat(i, i, c(1e-12, 0));

  for (const el of input.elements) {
    switch (el.kind) {
      case 'resistor': {
        const na = pinNetMap.get(el.pins[0])!;
        const nb = pinNetMap.get(el.pins[1])!;
        stampAdmittance(na, nb, c(1 / Math.max(1e-9, el.resistanceOhms), 0));
        break;
      }
      case 'capacitor': {
        const na = pinNetMap.get(el.pins[0])!;
        const nb = pinNetMap.get(el.pins[1])!;
        stampAdmittance(na, nb, c(1e-12, omega * el.capacitanceF));
        break;
      }
      case 'inductor': {
        const na = pinNetMap.get(el.pins[0])!;
        const nb = pinNetMap.get(el.pins[1])!;
        const z = c(el.seriesResistanceOhms ?? 1e-4, omega * el.inductanceH);
        stampAdmittance(na, nb, cDiv(c(1, 0), z));
        break;
      }
      case 'impedance': {
        const na = pinNetMap.get(el.pins[0])!;
        const nb = pinNetMap.get(el.pins[1])!;
        const z = c(el.resistanceOhms, el.reactanceOhms);
        if (cAbs(z) < 1e-12) throw new Error(`Zero impedance in component ${el.id}`);
        stampAdmittance(na, nb, cDiv(c(1, 0), z));
        break;
      }
      case 'switch': {
        const na = pinNetMap.get(el.pins[0])!;
        const nb = pinNetMap.get(el.pins[1])!;
        stampAdmittance(na, nb, c(el.closed ? 1e4 : 1e-12, 0));
        break;
      }
      case 'ac_current_source': {
        const ia = netToIdx.get(pinNetMap.get(el.pins[0])!) ?? -1;
        const ib = netToIdx.get(pinNetMap.get(el.pins[1])!) ?? -1;
        const iPhasor = cPolar(el.rmsA, el.phaseDeg ?? 0);
        addRhs(ia, c(-iPhasor.re, -iPhasor.im));
        addRhs(ib, iPhasor);
        break;
      }
      case 'ac_voltage_source': {
        const nPos = pinNetMap.get(el.pins[0])!;
        const nNeg = pinNetMap.get(el.pins[1])!;
        const ip = netToIdx.get(nPos) ?? -1;
        const ineg = netToIdx.get(nNeg) ?? -1;
        const vPh = cPolar(el.rmsV, el.phaseDeg ?? 0);
        if (el.internalResistanceOhms && el.internalResistanceOhms > 0) {
          const g = 1 / el.internalResistanceOhms;
          stampAdmittance(nPos, nNeg, c(g, 0));
          addRhs(ip, c(vPh.re * g, vPh.im * g));
          addRhs(ineg, c(-vPh.re * g, -vPh.im * g));
        } else {
          const k = vAux.get(el.id)!;
          addMat(ip, k, c(1, 0));
          addMat(ineg, k, c(-1, 0));
          addMat(k, ip, c(1, 0));
          addMat(k, ineg, c(-1, 0));
          addRhs(k, vPh);
        }
        break;
      }
      case 'transformer_t': {
        const p1 = pinNetMap.get(el.pins[0])!;
        const p2 = pinNetMap.get(el.pins[1])!;
        const s1 = pinNetMap.get(el.pins[2])!;
        const s2 = pinNetMap.get(el.pins[3])!;
        const { coreNet, secIntNet } = xfrmInternals.get(el.id)!;

        // Primary winding series impedance Z1 = R1 + j*w*L1
        const z1 = c(Math.max(1e-6, el.r1Ohms), omega * Math.max(0, el.l1Henries));
        stampAdmittance(p1, coreNet, cDiv(c(1, 0), z1));

        // Explicit Shunt Core-Loss + Magnetizing Branch (Rc || j*w*Lm) across (coreNet, p2)
        const gCore = el.rcOhms > 0 && Number.isFinite(el.rcOhms) ? 1 / el.rcOhms : 0;
        const bMag = el.lmHenries > 0 && Number.isFinite(el.lmHenries) ? -1 / (omega * el.lmHenries) : 0;
        stampAdmittance(coreNet, p2, c(gCore, bMag));

        // Secondary winding series impedance Z2 = R2 + j*w*L2 between secIntNet and s1
        const z2 = c(Math.max(1e-6, el.r2Ohms), omega * Math.max(0, el.l2Henries));
        stampAdmittance(secIntNet, s1, cDiv(c(1, 0), z2));

        // Ideal transformer turns-ratio constraints:
        // KVL: (V_core - V_p2) - a * (V_secInt - V_s2) = 0
        // Auxiliary unknown k represents secondary winding current I_sec leaving secIntNet toward s1.
        // So primary winding absorbs I1 = (1/a) * I_sec leaving coreNet -> p2.
        const a = el.turnsRatio;
        const invA = 1 / a;
        const k = xAux.get(el.id)!;
        const iCore = netToIdx.get(coreNet) ?? -1;
        const iP2 = netToIdx.get(p2) ?? -1;
        const iSecInt = netToIdx.get(secIntNet) ?? -1;
        const iS2 = netToIdx.get(s2) ?? -1;

        // Primary KCL coupling (+1/a leaves coreNet, -1/a leaves p2)
        addMat(iCore, k, c(invA, 0));
        addMat(iP2, k, c(-invA, 0));
        // Secondary KCL coupling (-1 leaves secIntNet into ideal winding, +1 enters from s2)
        addMat(iSecInt, k, c(-1, 0));
        addMat(iS2, k, c(1, 0));

        // Turns-ratio voltage equation row k: (1/a)*(V_core - V_p2) - (V_secInt - V_s2) = 0
        addMat(k, iCore, c(invA, 0));
        addMat(k, iP2, c(-invA, 0));
        addMat(k, iSecInt, c(-1, 0));
        addMat(k, iS2, c(1, 0));
        break;
      }
    }
  }

  let sol: Complex[];
  try {
    sol = solveComplexLinearSystem(A, b);
  } catch (err) {
    return {
      converged: false,
      frequencyHz: input.frequencyHz,
      omegaRadS: omega,
      nodeVoltages: {},
      terminalVoltages: {},
      branchCurrents: {},
      branchPowers: {},
      totalActivePowerAbsorbedW: 0,
      totalReactivePowerAbsorbedVar: 0,
      powerBalanceErrorVa: 0,
      diagnostics: [(err as Error).message],
    };
  }

  const getV = (net: NetId): Complex => {
    const idx = netToIdx.get(net) ?? -1;
    return idx < 0 ? C_ZERO : sol[idx];
  };

  const nodeVoltages: Record<NetId, ComplexPhasor> = {};
  const terminalVoltages: Record<TerminalRef, ComplexPhasor> = {};
  for (const net of allNets) {
    if (!net.startsWith('__xfrm_')) nodeVoltages[net] = toPhasor(getV(net));
  }
  for (const [pin, net] of pinNetMap.entries()) {
    const vPhasor = toPhasor(getV(net));
    terminalVoltages[pin] = vPhasor;
    // Also expose resolved voltage by friendly pin name if NET: prefix
    if (pin.startsWith('NET:')) {
      nodeVoltages[pin] = vPhasor;
    }
  }

  const branchCurrents: Record<string, ComplexPhasor> = {};
  const branchPowers: Record<string, BranchACPower> = {};
  let sumAbsP = 0;
  let sumAbsQ = 0;
  let complexPowerBalance = C_ZERO;

  const recordBranch = (id: string, vDiff: Complex, iCurrent: Complex) => {
    branchCurrents[id] = toPhasor(iCurrent);
    const S = cMul(vDiff, cConj(iCurrent));
    const sVa = cAbs(S);
    const pf = sVa > 1e-12 ? S.re / sVa : 1;
    branchPowers[id] = { pWatts: S.re, qVar: S.im, sVa, pf };
    sumAbsP += S.re;
    sumAbsQ += S.im;
    complexPowerBalance = cAdd(complexPowerBalance, S);
  };

  for (const el of input.elements) {
    if (el.kind === 'transformer_t') {
      const p1 = pinNetMap.get(el.pins[0])!;
      const p2 = pinNetMap.get(el.pins[1])!;
      const s1 = pinNetMap.get(el.pins[2])!;
      const s2 = pinNetMap.get(el.pins[3])!;
      const { coreNet, secIntNet } = xfrmInternals.get(el.id)!;

      const z1 = c(Math.max(1e-6, el.r1Ohms), omega * Math.max(0, el.l1Henries));
      const iPrimary = cDiv(cSub(getV(p1), getV(coreNet)), z1);
      const z2 = c(Math.max(1e-6, el.r2Ohms), omega * Math.max(0, el.l2Henries));
      const iSecondary = cDiv(cSub(getV(secIntNet), getV(s1)), z2); // current exiting secondary+ terminal

      const vPrim = cSub(getV(p1), getV(p2));
      const vSec = cSub(getV(s1), getV(s2));
      // Net complex power absorbed by transformer = S_in_primary - S_out_secondary = copper + core losses + magnetizing VAR!
      const sNet = cSub(cMul(vPrim, cConj(iPrimary)), cMul(vSec, cConj(iSecondary)));
      branchCurrents[`${el.id}:primary`] = toPhasor(iPrimary);
      branchCurrents[`${el.id}:secondary`] = toPhasor(iSecondary);
      branchCurrents[el.id] = toPhasor(iPrimary);
      const sVa = cAbs(sNet);
      branchPowers[el.id] = {
        pWatts: sNet.re,
        qVar: sNet.im,
        sVa,
        pf: sVa > 1e-12 ? sNet.re / sVa : 1,
      };
      sumAbsP += sNet.re;
      sumAbsQ += sNet.im;
      complexPowerBalance = cAdd(complexPowerBalance, sNet);
      continue;
    }

    const n0 = pinNetMap.get(el.pins[0])!;
    const n1 = pinNetMap.get(el.pins[1])!;
    const vDiff = cSub(getV(n0), getV(n1));

    switch (el.kind) {
      case 'resistor':
        recordBranch(el.id, vDiff, c(vDiff.re / el.resistanceOhms, vDiff.im / el.resistanceOhms));
        break;
      case 'capacitor':
        recordBranch(el.id, vDiff, cMul(vDiff, c(1e-12, omega * el.capacitanceF)));
        break;
      case 'inductor': {
        const z = c(el.seriesResistanceOhms ?? 1e-4, omega * el.inductanceH);
        recordBranch(el.id, vDiff, cDiv(vDiff, z));
        break;
      }
      case 'impedance': {
        const z = c(el.resistanceOhms, el.reactanceOhms);
        recordBranch(el.id, vDiff, cDiv(vDiff, z));
        break;
      }
      case 'switch':
        recordBranch(el.id, vDiff, cMul(vDiff, c(el.closed ? 1e4 : 1e-12, 0)));
        break;
      case 'ac_current_source':
        recordBranch(el.id, vDiff, cPolar(el.rmsA, el.phaseDeg ?? 0));
        break;
      case 'ac_voltage_source': {
        if (el.internalResistanceOhms && el.internalResistanceOhms > 0) {
          const vPh = cPolar(el.rmsV, el.phaseDeg ?? 0);
          const iBranch = c(
            (vDiff.re - vPh.re) / el.internalResistanceOhms,
            (vDiff.im - vPh.im) / el.internalResistanceOhms,
          );
          recordBranch(el.id, vDiff, iBranch);
        } else {
          const iAux = sol[vAux.get(el.id)!];
          recordBranch(el.id, vDiff, iAux);
        }
        break;
      }
    }
  }

  return {
    converged: true,
    frequencyHz: input.frequencyHz,
    omegaRadS: omega,
    nodeVoltages,
    terminalVoltages,
    branchCurrents,
    branchPowers,
    totalActivePowerAbsorbedW: sumAbsP,
    totalReactivePowerAbsorbedVar: sumAbsQ,
    powerBalanceErrorVa: cAbs(complexPowerBalance),
    diagnostics,
  };
}

export interface RLCFrequencyPoint {
  frequencyHz: number;
  omegaRadS: number;
  impedanceMagOhms: number;
  impedancePhaseDeg: number;
  currentMagA: number;
  powerFactor: number;
  vResistorV: number;
  vInductorV: number;
  vCapacitorV: number;
}

export interface RLCFrequencySweepResult {
  resonantFrequencyHz: number;
  qFactor: number;
  bandwidthHz: number;
  points: RLCFrequencyPoint[];
}

/**
 * Solves a series RLC circuit across frequencies using complex AC Phasor MNA (`solveACPhasor`).
 */
export function sweepSeriesRLC(params: {
  rOhms: number;
  lHenries: number;
  cFarads: number;
  rmsV: number;
  frequenciesHz: number[];
}): RLCFrequencySweepResult {
  const { rOhms, lHenries, cFarads, rmsV, frequenciesHz } = params;
  const resonantFrequencyHz = 1 / (2 * Math.PI * Math.sqrt(lHenries * cFarads));
  const qFactor = (1 / rOhms) * Math.sqrt(lHenries / cFarads);
  const bandwidthHz = resonantFrequencyHz / qFactor;

  const points: RLCFrequencyPoint[] = frequenciesHz.map((frequencyHz) => {
    const sol = solveACPhasor({
      frequencyHz,
      referenceNode: 'NET:0',
      elements: [
        { id: 'VAC', kind: 'ac_voltage_source', pins: ['NET:IN', 'NET:0'], rmsV, phaseDeg: 0 },
        { id: 'R', kind: 'resistor', pins: ['NET:IN', 'NET:N1'], resistanceOhms: rOhms },
        { id: 'L', kind: 'inductor', pins: ['NET:N1', 'NET:N2'], inductanceH: lHenries, seriesResistanceOhms: 0 },
        { id: 'C', kind: 'capacitor', pins: ['NET:N2', 'NET:0'], capacitanceF: cFarads },
      ],
    });

    const iPh = sol.branchCurrents.R;
    const vSource = sol.nodeVoltages['NET:IN'];
    const zComplex = cDiv(vSource, iPh);
    const vN1 = sol.nodeVoltages['NET:N1'];
    const vN2 = sol.nodeVoltages['NET:N2'];

    return {
      frequencyHz,
      omegaRadS: sol.omegaRadS,
      impedanceMagOhms: cAbs(zComplex),
      impedancePhaseDeg: cArgDeg(zComplex),
      currentMagA: iPh.mag,
      powerFactor: sol.branchPowers.VAC ? Math.abs(sol.branchPowers.VAC.pf) : 1,
      vResistorV: cAbs(cSub(vSource, vN1)),
      vInductorV: cAbs(cSub(vN1, vN2)),
      vCapacitorV: vN2.mag,
    };
  });

  return { resonantFrequencyHz, qFactor, bandwidthHz, points };
}

export interface ThreePhaseLoadBranch {
  resistanceOhms: number;
  inductanceH?: number;
  capacitanceF?: number;
}

export interface ThreePhaseSystemInput {
  frequencyHz: number;
  connection: 'STAR' | 'DELTA';
  /** Line-to-line supply RMS voltage (e.g., 400 V or 415 V). */
  lineVoltageRmsV: number;
  loads: [ThreePhaseLoadBranch, ThreePhaseLoadBranch, ThreePhaseLoadBranch];
  neutralConnected?: boolean;
  /** Optional open-line wire fault flags breaking 3-phase circuit continuity. */
  openLines?: { R?: boolean; Y?: boolean; B?: boolean; N?: boolean };
  /** Optional physical bench wires over 3P:R_SUP..3P:N_SUP and 3P:Z1_A..3P:Z3_B. */
  wires?: JumperWire[];
}

export interface ThreePhaseResult {
  converged: boolean;
  connection: 'STAR' | 'DELTA';
  vLineRyV: number;
  vLineYbV: number;
  vLineBrV: number;
  vPhaseRnV: number;
  vPhaseYnV: number;
  vPhaseBnV: number;
  iLineRA: ComplexPhasor;
  iLineYA: ComplexPhasor;
  iLineBA: ComplexPhasor;
  iNeutralA: ComplexPhasor;
  iPhase1A: ComplexPhasor;
  iPhase2A: ComplexPhasor;
  iPhase3A: ComplexPhasor;
  lineToPhaseVoltageRatio: number;
  lineToPhaseCurrentRatio: number;
  totalActivePowerW: number;
  totalReactivePowerVar: number;
  wattmeter1W: number;
  wattmeter2W: number;
}

/**
 * Solves balanced or unbalanced 3-Phase Star / Delta networks cleanly using AC Phasor MNA
 * (including asymmetric open-line & floating-neutral fault behavior).
 */
export function solveThreePhaseSystem(input: ThreePhaseSystemInput): ThreePhaseResult {
  const omega = 2 * Math.PI * Math.max(1e-6, input.frequencyHz);
  const vPhaseSrc = input.lineVoltageRmsV / Math.sqrt(3);
  const useWires = Boolean(input.wires);

  const supR = useWires ? '3P:R_SUP' : 'NET:R_L';
  const supY = useWires ? '3P:Y_SUP' : 'NET:Y_L';
  const supB = useWires ? '3P:B_SUP' : 'NET:B_L';
  const supN = useWires ? '3P:N_SUP' : 'NET:N_L';

  const elements: ACElement[] = [
    // Symmetrical 120-deg Y-source referenced to NET:G_SRC
    { id: 'VR', kind: 'ac_voltage_source', pins: ['NET:R_SRC', 'NET:G_SRC'], rmsV: vPhaseSrc, phaseDeg: 0 },
    { id: 'VY', kind: 'ac_voltage_source', pins: ['NET:Y_SRC', 'NET:G_SRC'], rmsV: vPhaseSrc, phaseDeg: -120 },
    { id: 'VB', kind: 'ac_voltage_source', pins: ['NET:B_SRC', 'NET:G_SRC'], rmsV: vPhaseSrc, phaseDeg: 120 },
    // Supply line switches allowing open-line faults
    { id: 'LINE_R', kind: 'switch', pins: ['NET:R_SRC', supR], closed: !input.openLines?.R },
    { id: 'LINE_Y', kind: 'switch', pins: ['NET:Y_SRC', supY], closed: !input.openLines?.Y },
    { id: 'LINE_B', kind: 'switch', pins: ['NET:B_SRC', supB], closed: !input.openLines?.B },
  ];

  if (input.connection === 'STAR' || useWires) {
    elements.push({
      id: 'LINE_N',
      kind: 'switch',
      pins: ['NET:G_SRC', supN],
      closed: Boolean(input.neutralConnected && !input.openLines?.N),
    });
  }

  const branchZ = (b: ThreePhaseLoadBranch) => {
    const xL = b.inductanceH ? omega * b.inductanceH : 0;
    const xC = b.capacitanceF ? -1 / (omega * b.capacitanceF) : 0;
    return { r: b.resistanceOhms, x: xL + xC };
  };

  let ph1Pins: [TerminalRef, TerminalRef];
  let ph2Pins: [TerminalRef, TerminalRef];
  let ph3Pins: [TerminalRef, TerminalRef];

  if (useWires) {
    ph1Pins = ['3P:Z1_A', '3P:Z1_B'];
    ph2Pins = ['3P:Z2_A', '3P:Z2_B'];
    ph3Pins = ['3P:Z3_A', '3P:Z3_B'];
  } else if (input.connection === 'STAR') {
    ph1Pins = ['NET:R_L', 'NET:N_L'];
    ph2Pins = ['NET:Y_L', 'NET:N_L'];
    ph3Pins = ['NET:B_L', 'NET:N_L'];
  } else {
    ph1Pins = ['NET:R_L', 'NET:Y_L'];
    ph2Pins = ['NET:Y_L', 'NET:B_L'];
    ph3Pins = ['NET:B_L', 'NET:R_L'];
  }

  const z1 = branchZ(input.loads[0]);
  const z2 = branchZ(input.loads[1]);
  const z3 = branchZ(input.loads[2]);
  elements.push(
    { id: 'PH1', kind: 'impedance', pins: ph1Pins, resistanceOhms: z1.r, reactanceOhms: z1.x },
    { id: 'PH2', kind: 'impedance', pins: ph2Pins, resistanceOhms: z2.r, reactanceOhms: z2.x },
    { id: 'PH3', kind: 'impedance', pins: ph3Pins, resistanceOhms: z3.r, reactanceOhms: z3.x },
  );

  const sol = solveACPhasor({
    frequencyHz: input.frequencyHz,
    referenceNode: 'NET:G_SRC',
    elements,
    wires: input.wires,
  });

  const vR = sol.terminalVoltages[supR] ?? toPhasor(C_ZERO);
  const vY = sol.terminalVoltages[supY] ?? toPhasor(C_ZERO);
  const vB = sol.terminalVoltages[supB] ?? toPhasor(C_ZERO);

  const vZ1A = sol.terminalVoltages[ph1Pins[0]] ?? toPhasor(C_ZERO);
  const vZ1B = sol.terminalVoltages[ph1Pins[1]] ?? toPhasor(C_ZERO);
  const vZ2A = sol.terminalVoltages[ph2Pins[0]] ?? toPhasor(C_ZERO);
  const vZ2B = sol.terminalVoltages[ph2Pins[1]] ?? toPhasor(C_ZERO);
  const vZ3A = sol.terminalVoltages[ph3Pins[0]] ?? toPhasor(C_ZERO);
  const vZ3B = sol.terminalVoltages[ph3Pins[1]] ?? toPhasor(C_ZERO);

  const vLineRyV = cAbs(cSub(vR, vY));
  const vLineYbV = cAbs(cSub(vY, vB));
  const vLineBrV = cAbs(cSub(vB, vR));

  const vPhaseRnV = cAbs(cSub(vZ1A, vZ1B));
  const vPhaseYnV = cAbs(cSub(vZ2A, vZ2B));
  const vPhaseBnV = cAbs(cSub(vZ3A, vZ3B));

  const iLineRA = sol.branchCurrents.LINE_R;
  const iLineYA = sol.branchCurrents.LINE_Y;
  const iLineBA = sol.branchCurrents.LINE_B;
  const iNeutralA =
    sol.branchCurrents.LINE_N ?? toPhasor(C_ZERO);

  const iPhase1A = sol.branchCurrents.PH1;
  const iPhase2A = sol.branchCurrents.PH2;
  const iPhase3A = sol.branchCurrents.PH3;

  const avgLineV = (vLineRyV + vLineYbV + vLineBrV) / 3;
  const avgPhaseV = (vPhaseRnV + vPhaseYnV + vPhaseBnV) / 3;
  const avgLineI = (iLineRA.mag + iLineYA.mag + iLineBA.mag) / 3;
  const avgPhaseI = (iPhase1A.mag + iPhase2A.mag + iPhase3A.mag) / 3;

  const pTotal =
    (sol.branchPowers.PH1?.pWatts ?? 0) +
    (sol.branchPowers.PH2?.pWatts ?? 0) +
    (sol.branchPowers.PH3?.pWatts ?? 0);
  const qTotal =
    (sol.branchPowers.PH1?.qVar ?? 0) +
    (sol.branchPowers.PH2?.qVar ?? 0) +
    (sol.branchPowers.PH3?.qVar ?? 0);

  // Two-wattmeter method (potential coils referenced to B phase): W1 = Re(V_RB * I_R*), W2 = Re(V_YB * I_Y*)
  const wattmeter1W = cMul(cSub(vR, vB), cConj(iLineRA)).re;
  const wattmeter2W = cMul(cSub(vY, vB), cConj(iLineYA)).re;

  return {
    converged: sol.converged,
    connection: input.connection,
    vLineRyV,
    vLineYbV,
    vLineBrV,
    vPhaseRnV,
    vPhaseYnV,
    vPhaseBnV,
    iLineRA,
    iLineYA,
    iLineBA,
    iNeutralA,
    iPhase1A,
    iPhase2A,
    iPhase3A,
    lineToPhaseVoltageRatio: avgPhaseV > 1e-9 ? avgLineV / avgPhaseV : 0,
    lineToPhaseCurrentRatio: avgPhaseI > 1e-9 ? avgLineI / avgPhaseI : 0,
    totalActivePowerW: pTotal,
    totalReactivePowerVar: qTotal,
    wattmeter1W,
    wattmeter2W,
  };
}
