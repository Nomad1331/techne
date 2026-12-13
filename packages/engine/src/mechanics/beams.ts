import { evaluateMathExpression } from './expr_eval.js';

const DEG_TO_RAD = Math.PI / 180;

export type BeamSupportKind = 'hinge' | 'pin' | 'roller' | 'fixed';

export interface BeamSupportInput {
  id?: string;
  kind: BeamSupportKind;
  xM: number;
}

export type BeamLoadInput =
  | {
      id?: string;
      kind: 'point';
      /** Positive magnitude in N (>= 0). */
      magnitudeN: number;
      xM: number;
      /** Force direction in degrees (default -90 = straight downward). */
      angleDeg?: number;
    }
  | {
      id?: string;
      kind: 'moment';
      /** Concentrated couple in N*m (CCW positive). */
      momentNm: number;
      xM: number;
    }
  | {
      id?: string;
      kind: 'distributed';
      startXM: number;
      endXM: number;
      /** Downward load intensity at startXM in N/m (UDL: start === end; UVL: triangle; Trapezoidal: distinct). */
      startIntensityNpm: number;
      endIntensityNpm: number;
    };

export interface BeamSupportReaction {
  id: string;
  kind: BeamSupportKind;
  xM: number;
  rxN: number;
  ryN: number;
  momentNm: number;
}

export interface BeamDiagramPoint {
  xM: number;
  shearN: number;
  momentNm: number;
}

export interface BeamSolveResult {
  valid: boolean;
  reason?: string;
  lengthM: number;
  supports: BeamSupportReaction[];
  totalAppliedFxN: number;
  totalAppliedFyN: number;
  totalAppliedMomentOriginNm: number;
  residualFxN: number;
  residualFyN: number;
  residualMomentNm: number;
  maxAbsShearN: number;
  maxAbsMomentNm: number;
  diagram: BeamDiagramPoint[];
}

function normalizeSupportKind(kind: BeamSupportKind): 'hinge' | 'roller' | 'fixed' {
  return kind === 'pin' ? 'hinge' : kind;
}

/**
 * Evaluates equivalent force and CCW moment about x = 0 for any beam load, optionally clipped to [0, cutXM].
 */
function evaluateLoadContribution(
  load: BeamLoadInput,
  cutXM?: number,
): { fxN: number; fyN: number; momentOriginNm: number } {
  if (load.kind === 'point') {
    if (cutXM !== undefined && load.xM >= cutXM) {
      return { fxN: 0, fyN: 0, momentOriginNm: 0 };
    }
    const angle = load.angleDeg ?? -90;
    const rad = angle * DEG_TO_RAD;
    const cos = Math.abs(Math.cos(rad)) < 1e-12 ? 0 : Math.cos(rad);
    const sin = Math.abs(Math.sin(rad)) < 1e-12 ? 0 : Math.sin(rad);
    const fxN = load.magnitudeN * cos;
    const fyN = load.magnitudeN * sin;
    return { fxN, fyN, momentOriginNm: load.xM * fyN };
  }

  if (load.kind === 'moment') {
    if (cutXM !== undefined && load.xM >= cutXM) {
      return { fxN: 0, fyN: 0, momentOriginNm: 0 };
    }
    return { fxN: 0, fyN: 0, momentOriginNm: load.momentNm };
  }

  // Distributed load (UDL / UVL / Trapezoidal) integrated analytically over [a, b]
  const a = load.startXM;
  const b = cutXM !== undefined ? Math.min(load.endXM, cutXM) : load.endXM;
  if (b <= a) {
    return { fxN: 0, fyN: 0, momentOriginNm: 0 };
  }

  const fullLen = load.endXM - load.startXM;
  const subLen = b - a;
  const w1 = load.startIntensityNpm;
  const wEnd = w1 + ((load.endIntensityNpm - w1) * subLen) / fullLen;

  const rectDownN = w1 * subLen;
  const triDownN = 0.5 * (wEnd - w1) * subLen;
  const totalDownN = rectDownN + triDownN;

  // Downward force creates negative CCW moment about origin O: -integral(w(x) * x dx)
  const momentDownAboutOrigin = rectDownN * (a + 0.5 * subLen) + triDownN * (a + (2 / 3) * subLen);
  return {
    fxN: 0,
    fyN: -totalDownN,
    momentOriginNm: -momentDownAboutOrigin,
  };
}

/**
 * Computes exact internal Shear Force V(x) and Bending Moment M(x) at coordinate x (left free-body cut).
 */
export function sampleBeamSection(
  xM: number,
  supports: readonly BeamSupportReaction[],
  loads: readonly BeamLoadInput[],
): BeamDiagramPoint {
  let fyLeft = 0;
  let momentLeftAtOrigin = 0;

  // Concentrated point reaction at x_s contributes at cut x only for x > x_s (except exact right end check)
  for (const s of supports) {
    if (s.xM <= xM - 1e-12) {
      fyLeft += s.ryN;
      momentLeftAtOrigin += s.xM * s.ryN + s.momentNm;
    }
  }

  for (const load of loads) {
    const c = evaluateLoadContribution(load, xM);
    fyLeft += c.fyN;
    momentLeftAtOrigin += c.momentOriginNm;
  }

  // Internal shear V(x) = sum(Fy_left); Internal sagging moment M(x) = sum(x * Fy_left) - sum(M_O_left_incl_x*Fy)
  // Wait carefully: M_internal(x) + sum(M_applied + (x_i - x) * Fy_i) = 0
  // => M_internal(x) = sum(x * Fy_i - (x_i * Fy_i + M_applied_i)) = x * fyLeft - momentLeftAtOrigin!
  const shearN = fyLeft;
  const momentNm = xM * fyLeft - momentLeftAtOrigin;
  return { xM, shearN, momentNm };
}

/**
 * Solves statically determinate 1D beams (AMRD-07, AMRD-12):
 * supports Roller, Hinge/Pin, and Fixed supports under Point loads, Couples, UDL, UVL, and Trapezoidal loads.
 */
export function solveBeamReactions(
  lengthM: number,
  supportsInput: readonly BeamSupportInput[],
  loads: readonly BeamLoadInput[],
  diagramSamples = 41,
): BeamSolveResult {
  const invalid = (reason: string): BeamSolveResult => ({
    valid: false,
    reason,
    lengthM,
    supports: [],
    totalAppliedFxN: 0,
    totalAppliedFyN: 0,
    totalAppliedMomentOriginNm: 0,
    residualFxN: 0,
    residualFyN: 0,
    residualMomentNm: 0,
    maxAbsShearN: 0,
    maxAbsMomentNm: 0,
    diagram: [],
  });

  if (!Number.isFinite(lengthM) || lengthM <= 0) {
    return invalid('Beam lengthM must be finite and > 0.');
  }

  if (supportsInput.length === 0) {
    return invalid('Beam has no supports (unstable mechanism).');
  }

  for (let i = 0; i < supportsInput.length; i++) {
    const s = supportsInput[i];
    if (!Number.isFinite(s.xM) || s.xM < -1e-9 || s.xM > lengthM + 1e-9) {
      return invalid(`Support ${i + 1} xM=${s.xM} lies outside [0, ${lengthM}].`);
    }
  }

  // Validate loads and accumulate total applied Fx, Fy, M_origin
  let totalAppliedFxN = 0;
  let totalAppliedFyN = 0;
  let totalAppliedMomentOriginNm = 0;

  for (let i = 0; i < loads.length; i++) {
    const l = loads[i];
    if (l.kind === 'point') {
      if (!Number.isFinite(l.magnitudeN) || l.magnitudeN < 0 || !Number.isFinite(l.xM) || l.xM < 0 || l.xM > lengthM) {
        return invalid(`Invalid point load at index ${i}.`);
      }
      if (l.angleDeg !== undefined && !Number.isFinite(l.angleDeg)) {
        return invalid(`Non-finite angleDeg on point load at index ${i}.`);
      }
    } else if (l.kind === 'moment') {
      if (!Number.isFinite(l.momentNm) || !Number.isFinite(l.xM) || l.xM < 0 || l.xM > lengthM) {
        return invalid(`Invalid point moment at index ${i}.`);
      }
    } else {
      if (
        !Number.isFinite(l.startXM) ||
        !Number.isFinite(l.endXM) ||
        !Number.isFinite(l.startIntensityNpm) ||
        !Number.isFinite(l.endIntensityNpm) ||
        l.startXM < 0 ||
        l.endXM > lengthM ||
        l.endXM <= l.startXM
      ) {
        return invalid(`Invalid distributed load bounds/intensity at index ${i}.`);
      }
    }
    const contrib = evaluateLoadContribution(l);
    totalAppliedFxN += contrib.fxN;
    totalAppliedFyN += contrib.fyN;
    totalAppliedMomentOriginNm += contrib.momentOriginNm;
  }

  // Determine statically determinate support configuration
  const supports: BeamSupportReaction[] = supportsInput.map((s, idx) => ({
    id: s.id ?? `R${idx + 1}`,
    kind: s.kind,
    xM: s.xM,
    rxN: 0,
    ryN: 0,
    momentNm: 0,
  }));

  const normalizedKinds = supports.map((s) => normalizeSupportKind(s.kind));
  const fixedCount = normalizedKinds.filter((k) => k === 'fixed').length;
  const hingeIndices = normalizedKinds.flatMap((k, idx) => (k === 'hinge' ? [idx] : []));

  if (fixedCount === 1 && supports.length === 1) {
    // Cantilever / Fixed support: Rx + F_app_x = 0, Ry + F_app_y = 0, M_fixed + x_s*Ry + M_app_O = 0
    const s = supports[0];
    s.rxN = -totalAppliedFxN;
    s.ryN = -totalAppliedFyN;
    s.momentNm = -(totalAppliedMomentOriginNm + s.xM * s.ryN);
  } else if (fixedCount === 0 && supports.length === 2) {
    const s0 = supports[0];
    const s1 = supports[1];
    const span = s1.xM - s0.xM;
    if (Math.abs(span) < 1e-8) {
      return invalid('Two supports cannot sit at the identical xM coordinate.');
    }

    if (hingeIndices.length === 0 && Math.abs(totalAppliedFxN) > 1e-6) {
      return invalid('Dual roller beam has zero horizontal restraint for nonzero applied Fx.');
    }
    if (hingeIndices.length > 1) {
      return invalid('Beam with multiple hinges + axial redundancy is statically indeterminate.');
    }

    if (hingeIndices.length === 1) {
      supports[hingeIndices[0]].rxN = -totalAppliedFxN;
    }

    // Sum moments about support 0 = 0 => (x1 - x0)*Ry1 + (M_app_O - x0 * F_app_y) = 0
    const momentAboutS0 = totalAppliedMomentOriginNm - s0.xM * totalAppliedFyN;
    s1.ryN = -momentAboutS0 / span;
    s0.ryN = -totalAppliedFyN - s1.ryN;
  } else {
    return invalid(
      `Unsupported or statically indeterminate support layout (${supports.length} supports, ${fixedCount} fixed).`,
    );
  }

  const residualFxN = totalAppliedFxN + supports.reduce((acc, s) => acc + s.rxN, 0);
  const residualFyN = totalAppliedFyN + supports.reduce((acc, s) => acc + s.ryN, 0);
  const residualMomentNm =
    totalAppliedMomentOriginNm + supports.reduce((acc, s) => acc + s.xM * s.ryN + s.momentNm, 0);

  // Build dense SFD & BMD including critical discontinuity offsets (+eps / -eps around concentrated nodes)
  const sampleCount = Math.max(2, diagramSamples);
  const criticalXs = new Set<number>();
  for (let i = 0; i < sampleCount; i++) {
    criticalXs.add((i / (sampleCount - 1)) * lengthM);
  }
  const eps = Math.min(1e-9, lengthM * 1e-8);
  for (const s of supports) {
    criticalXs.add(Math.max(0, s.xM - eps));
    criticalXs.add(Math.min(lengthM, s.xM + eps));
  }
  for (const l of loads) {
    if (l.kind === 'point' || l.kind === 'moment') {
      criticalXs.add(Math.max(0, l.xM - eps));
      criticalXs.add(Math.min(lengthM, l.xM + eps));
    } else {
      criticalXs.add(l.startXM);
      criticalXs.add(l.endXM);
    }
  }

  const sortedXs = [...criticalXs].sort((a, b) => a - b);
  // Refine any smooth zero-shear crossing V(x) = 0 so parabolic moment extrema are captured accurately
  const refinedXs = new Set<number>(sortedXs);
  for (let i = 0; i < sortedXs.length - 1; i++) {
    const xA = sortedXs[i];
    const xB = sortedXs[i + 1];
    if (xB - xA < 1e-4) continue;
    const vA = sampleBeamSection(xA, supports, loads).shearN;
    const vB = sampleBeamSection(xB, supports, loads).shearN;
    if ((vA > 1e-9 && vB < -1e-9) || (vA < -1e-9 && vB > 1e-9)) {
      let lo = xA;
      let hi = xB;
      let vLo = vA;
      for (let it = 0; it < 24; it++) {
        const mid = 0.5 * (lo + hi);
        const vMid = sampleBeamSection(mid, supports, loads).shearN;
        if (Math.abs(vMid) < 1e-9) {
          lo = hi = mid;
          break;
        }
        if ((vLo > 0 && vMid > 0) || (vLo < 0 && vMid < 0)) {
          lo = mid;
          vLo = vMid;
        } else {
          hi = mid;
        }
      }
      refinedXs.add(0.5 * (lo + hi));
    }
  }

  const finalXs = [...refinedXs].sort((a, b) => a - b);
  const diagram: BeamDiagramPoint[] = [];
  let maxAbsShearN = 0;
  let maxAbsMomentNm = 0;

  for (const xM of finalXs) {
    const pt = sampleBeamSection(xM, supports, loads);
    diagram.push(pt);
    maxAbsShearN = Math.max(maxAbsShearN, Math.abs(pt.shearN));
    maxAbsMomentNm = Math.max(maxAbsMomentNm, Math.abs(pt.momentNm));
  }

  return {
    valid: true,
    lengthM,
    supports,
    totalAppliedFxN,
    totalAppliedFyN,
    totalAppliedMomentOriginNm,
    residualFxN,
    residualFyN,
    residualMomentNm,
    maxAbsShearN,
    maxAbsMomentNm,
    diagram,
  };
}

export interface BeamAlgorithmParityResult {
  codeOk: boolean;
  error?: string;
  userRaN: number;
  userRbN: number;
  engineRaN: number;
  engineRbN: number;
  matched: boolean;
}

/**
 * Shared AMRD-12 formula verifier checking user-authored Rb & Ra expressions
 * strictly against solveBeamReactions().
 */
export function evaluateBeamAlgorithmParity(params: {
  lengthM: number;
  supportAXM: number;
  supportBXM: number;
  w1N: number;
  x1M: number;
  w2N: number;
  x2M: number;
  udlNpm: number;
  rbExpr: string;
  raExpr: string;
}): BeamAlgorithmParityResult {
  const sol = solveBeamReactions(
    params.lengthM,
    [
      { id: 'A', kind: 'hinge', xM: params.supportAXM },
      { id: 'B', kind: 'roller', xM: params.supportBXM },
    ],
    [
      { id: 'W1', kind: 'point', magnitudeN: params.w1N, xM: params.x1M, angleDeg: -90 },
      { id: 'W2', kind: 'point', magnitudeN: params.w2N, xM: params.x2M, angleDeg: -90 },
      ...(params.udlNpm > 0
        ? [{ kind: 'distributed' as const, startXM: 0, endXM: params.lengthM, startIntensityNpm: params.udlNpm, endIntensityNpm: params.udlNpm }]
        : []),
    ],
  );
  const engineRaN = sol.supports[0]?.ryN ?? 0;
  const engineRbN = sol.supports[1]?.ryN ?? 0;
  const scope = {
    w1: params.w1N,
    x1: params.x1M,
    w2: params.w2N,
    x2: params.x2M,
    udl: params.udlNpm,
    L: params.lengthM,
    xA: params.supportAXM,
    xB: params.supportBXM,
  };
  const rbEval = evaluateMathExpression(params.rbExpr, scope);
  if (!rbEval.ok) {
    return { codeOk: false, error: rbEval.error, userRaN: 0, userRbN: 0, engineRaN, engineRbN, matched: false };
  }
  const raEval = evaluateMathExpression(params.raExpr, { ...scope, Rb: rbEval.value });
  if (!raEval.ok) {
    return {
      codeOk: false,
      error: raEval.error,
      userRaN: 0,
      userRbN: rbEval.value,
      engineRaN,
      engineRbN,
      matched: false,
    };
  }
  const matched =
    sol.valid &&
    Math.abs(raEval.value - engineRaN) < 0.05 &&
    Math.abs(rbEval.value - engineRbN) < 0.05;

  return {
    codeOk: true,
    userRaN: raEval.value,
    userRbN: rbEval.value,
    engineRaN,
    engineRbN,
    matched,
  };
}
