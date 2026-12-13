import { DenseMatrixSystem } from '../circuit/linear_system.js';
import { evaluateMathExpression } from './expr_eval.js';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function wrapAngleDeg(angleDeg: number): number {
  const wrapped = ((angleDeg % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

export function classifyQuadrant(fxN: number, fyN: number, eps = 1e-9): string {
  const ax = Math.abs(fxN);
  const ay = Math.abs(fyN);
  if (ax <= eps && ay <= eps) return 'ZERO';
  if (ay <= eps) return fxN > 0 ? '+X' : '-X';
  if (ax <= eps) return fyN > 0 ? '+Y' : '-Y';
  if (fxN > 0 && fyN > 0) return 'I';
  if (fxN < 0 && fyN > 0) return 'II';
  if (fxN < 0 && fyN < 0) return 'III';
  return 'IV';
}

export interface CoplanarForceInput {
  id?: string;
  label?: string;
  /** Force magnitude in Newtons (must be >= 0). */
  magnitudeN: number;
  /** Direction angle in degrees (0 = +X, 90 = +Y, CCW positive). */
  angleDeg: number;
  /** Application point X in meters (default 0 for concurrent systems). */
  xM?: number;
  /** Application point Y in meters (default 0 for concurrent systems). */
  yM?: number;
}

export interface ResolvedForceRow {
  id: string;
  label: string;
  magnitudeN: number;
  angleDeg: number;
  xM: number;
  yM: number;
  fxN: number;
  fyN: number;
  /** Moment about origin O in N*m (CCW positive: x * Fy - y * Fx). */
  momentOriginNm: number;
}

export interface PolygonVertex {
  step: number;
  xN: number;
  yN: number;
}

export interface CoplanarSystemResult {
  valid: boolean;
  reason?: string;
  resolved: ResolvedForceRow[];
  sumFxN: number;
  sumFyN: number;
  sumMomentOriginNm: number;
  resultantN: number;
  resultantAngleDeg: number;
  quadrant: string;
  equilibrantN: number;
  equilibrantAngleDeg: number;
  /** Perpendicular distance from origin to the line of action of R (Varignon's theorem). */
  perpendicularDistM: number;
  /** Line of action intercept on X-axis (y = 0) if |Ry| > 1e-9, else null. */
  xInterceptM: number | null;
  /** Line of action intercept on Y-axis (x = 0) if |Rx| > 1e-9, else null. */
  yInterceptM: number | null;
  /** True when force sum and moment sum are both within tolerance and >= 1 force exists. */
  inEquilibrium: boolean;
  /** Force-table central ring touches center pin when |R| exceeds pin threshold. */
  centerPinContact: boolean;
  polygonVertices: PolygonVertex[];
  closureGapN: number;
  totalForceSumN: number;
  closureRatio: number;
}

export interface CoplanarSolveOptions {
  forceTolN?: number;
  momentTolNm?: number;
  centerPinThresholdN?: number;
}

/**
 * Solves concurrent and non-concurrent 2D coplanar force systems (AMRD-01, AMRD-02, AMRD-03, AMRD-11).
 * Uses CCW-positive angles from +X and CCW-positive moments (Mz = x*Fy - y*Fx).
 */
export function solveCoplanarSystem(
  forces: readonly CoplanarForceInput[],
  options: CoplanarSolveOptions = {},
): CoplanarSystemResult {
  const forceTolN = options.forceTolN ?? 1e-4;
  const momentTolNm = options.momentTolNm ?? 1e-4;
  const pinThreshold = options.centerPinThresholdN ?? 0.05;

  const emptyResult = (reason: string): CoplanarSystemResult => ({
    valid: false,
    reason,
    resolved: [],
    sumFxN: 0,
    sumFyN: 0,
    sumMomentOriginNm: 0,
    resultantN: 0,
    resultantAngleDeg: 0,
    quadrant: 'ZERO',
    equilibrantN: 0,
    equilibrantAngleDeg: 180,
    perpendicularDistM: 0,
    xInterceptM: null,
    yInterceptM: null,
    inEquilibrium: false,
    centerPinContact: false,
    polygonVertices: [{ step: 0, xN: 0, yN: 0 }],
    closureGapN: 0,
    totalForceSumN: 0,
    closureRatio: 1,
  });

  if (forces.length === 0) {
    return emptyResult('Force list is empty.');
  }

  const resolved: ResolvedForceRow[] = [];
  const polygonVertices: PolygonVertex[] = [{ step: 0, xN: 0, yN: 0 }];
  let sumFxN = 0;
  let sumFyN = 0;
  let sumMomentOriginNm = 0;
  let totalForceSumN = 0;

  for (let i = 0; i < forces.length; i++) {
    const f = forces[i];
    const xM = f.xM ?? 0;
    const yM = f.yM ?? 0;
    if (
      !Number.isFinite(f.magnitudeN) ||
      !Number.isFinite(f.angleDeg) ||
      !Number.isFinite(xM) ||
      !Number.isFinite(yM) ||
      f.magnitudeN < 0
    ) {
      return emptyResult(`Invalid force entry at index ${i}: non-finite value or negative magnitude.`);
    }

    const angleDeg = wrapAngleDeg(f.angleDeg);
    const rad = angleDeg * DEG_TO_RAD;
    const fxN = f.magnitudeN * Math.cos(rad);
    const fyN = f.magnitudeN * Math.sin(rad);
    const momentOriginNm = xM * fyN - yM * fxN;

    sumFxN += fxN;
    sumFyN += fyN;
    sumMomentOriginNm += momentOriginNm;
    totalForceSumN += f.magnitudeN;

    resolved.push({
      id: f.id ?? `F${i + 1}`,
      label: f.label ?? f.id ?? `F${i + 1}`,
      magnitudeN: f.magnitudeN,
      angleDeg,
      xM,
      yM,
      fxN,
      fyN,
      momentOriginNm,
    });
    polygonVertices.push({ step: i + 1, xN: sumFxN, yN: sumFyN });
  }

  const resultantN = Math.hypot(sumFxN, sumFyN);
  const resultantAngleDeg = resultantN > 1e-12 ? wrapAngleDeg(Math.atan2(sumFyN, sumFxN) * RAD_TO_DEG) : 0;
  const equilibrantAngleDeg = resultantN > 1e-12 ? wrapAngleDeg(resultantAngleDeg + 180) : 0;

  const perpendicularDistM = resultantN > 1e-9 ? Math.abs(sumMomentOriginNm) / resultantN : 0;
  const xInterceptM = Math.abs(sumFyN) > 1e-9 ? sumMomentOriginNm / sumFyN : null;
  const yInterceptM = Math.abs(sumFxN) > 1e-9 ? -sumMomentOriginNm / sumFxN : null;

  const inEquilibrium = resultantN <= forceTolN && Math.abs(sumMomentOriginNm) <= momentTolNm;
  const closureRatio = totalForceSumN > 1e-12 ? resultantN / totalForceSumN : 0;

  return {
    valid: true,
    resolved,
    sumFxN,
    sumFyN,
    sumMomentOriginNm,
    resultantN,
    resultantAngleDeg,
    quadrant: classifyQuadrant(sumFxN, sumFyN),
    equilibrantN: resultantN,
    equilibrantAngleDeg,
    perpendicularDistM,
    xInterceptM,
    yInterceptM,
    inEquilibrium,
    centerPinContact: resultantN > pinThreshold,
    polygonVertices,
    closureGapN: resultantN,
    totalForceSumN,
    closureRatio,
  };
}

export interface LamiInput {
  forces: [CoplanarForceInput, CoplanarForceInput, CoplanarForceInput];
  ratioRelTol?: number;
  forceTolN?: number;
}

export interface LamiResult {
  valid: boolean;
  reason?: string;
  /** Internal angle opposite F1, F2, F3 in degrees. */
  oppositeAnglesDeg: [number, number, number];
  /** Individual F_i / sin(oppositeAngle_i) ratios in N. */
  lamiRatiosN: [number, number, number];
  meanRatioN: number;
  maxRelativeDeviation: number;
  /** True only when 3 forces surround origin (max cyclic gap < 180 deg) so positive magnitudes can balance. */
  canEquilibrateFromAngles: boolean;
  sumFxN: number;
  sumFyN: number;
  resultantN: number;
  isBalanced: boolean;
}

/**
 * Evaluates Lami's Theorem (AMRD-04): F1/sin(alpha) = F2/sin(beta) = F3/sin(gamma).
 * Explicitly checks geometric surrounding condition so half-plane configurations cannot pass vacuous sine checks.
 */
export function solveLamiTheorem(input: LamiInput): LamiResult {
  const ratioRelTol = input.ratioRelTol ?? 0.02;
  const forceTolN = input.forceTolN ?? 0.05;

  const invalid = (reason: string): LamiResult => ({
    valid: false,
    reason,
    oppositeAnglesDeg: [0, 0, 0],
    lamiRatiosN: [0, 0, 0],
    meanRatioN: 0,
    maxRelativeDeviation: 1,
    canEquilibrateFromAngles: false,
    sumFxN: 0,
    sumFyN: 0,
    resultantN: 0,
    isBalanced: false,
  });

  for (let i = 0; i < 3; i++) {
    const f = input.forces[i];
    if (!Number.isFinite(f.magnitudeN) || !Number.isFinite(f.angleDeg) || f.magnitudeN <= 0) {
      return invalid(`Force ${i + 1} must have finite positive magnitude and finite angle.`);
    }
  }

  // Sort cyclic angles to detect collinearity or half-plane clustering (gap >= 180 deg)
  const indexed = input.forces
    .map((f, idx) => ({ idx, angle: wrapAngleDeg(f.angleDeg) }))
    .sort((a, b) => a.angle - b.angle);

  const g0 = indexed[1].angle - indexed[0].angle;
  const g1 = indexed[2].angle - indexed[1].angle;
  const g2 = 360 - indexed[2].angle + indexed[0].angle;
  const maxGap = Math.max(g0, g1, g2);
  const minGap = Math.min(g0, g1, g2);

  if (minGap <= 1e-4) {
    return invalid('Two or more forces are collinear; Lami non-collinear condition violated.');
  }

  // Opposite angle to vector idx is the cyclic angle between the other two vectors around the origin.
  const cyclicGapBetween = (aDeg: number, bDeg: number): number => {
    const diff = Math.abs(wrapAngleDeg(aDeg) - wrapAngleDeg(bDeg));
    return diff > 180 ? 360 - diff : diff;
  };

  const alpha = cyclicGapBetween(input.forces[1].angleDeg, input.forces[2].angleDeg);
  const beta = cyclicGapBetween(input.forces[2].angleDeg, input.forces[0].angleDeg);
  const gamma = cyclicGapBetween(input.forces[0].angleDeg, input.forces[1].angleDeg);

  const canEquilibrateFromAngles = maxGap < 180 - 1e-4;
  const sA = Math.sin(alpha * DEG_TO_RAD);
  const sB = Math.sin(beta * DEG_TO_RAD);
  const sG = Math.sin(gamma * DEG_TO_RAD);

  if (Math.abs(sA) < 1e-6 || Math.abs(sB) < 1e-6 || Math.abs(sG) < 1e-6) {
    return invalid('Antiparallel or degenerate force angles produce sin(angle) = 0.');
  }

  const r1 = input.forces[0].magnitudeN / sA;
  const r2 = input.forces[1].magnitudeN / sB;
  const r3 = input.forces[2].magnitudeN / sG;
  const meanRatioN = (r1 + r2 + r3) / 3;
  const maxDev = Math.max(Math.abs(r1 - meanRatioN), Math.abs(r2 - meanRatioN), Math.abs(r3 - meanRatioN));
  const maxRelativeDeviation = meanRatioN > 1e-12 ? maxDev / meanRatioN : 1;

  const sys = solveCoplanarSystem(input.forces, { forceTolN });
  const isBalanced =
    canEquilibrateFromAngles &&
    sys.resultantN <= forceTolN &&
    maxRelativeDeviation <= ratioRelTol;

  return {
    valid: true,
    oppositeAnglesDeg: [alpha, beta, gamma],
    lamiRatiosN: [r1, r2, r3],
    meanRatioN,
    maxRelativeDeviation,
    canEquilibrateFromAngles,
    sumFxN: sys.sumFxN,
    sumFyN: sys.sumFyN,
    resultantN: sys.resultantN,
    isBalanced,
  };
}

export interface BellCrankLoadItem {
  weightN: number;
  distanceM: number;
}

export interface BellCrankInput {
  /** Hanging weights along the horizontal arm (distance measured from fulcrum in meters). */
  loads: readonly BellCrankLoadItem[];
  /** Vertical arm moment arm length L_spring in meters (> 0). */
  springArmLengthM: number;
  /** Applied spring balance tension in Newtons (>= 0). */
  springTensionN: number;
  /** Angle between crank arms in degrees (default 90 deg). */
  leverAngleDeg?: number;
  momentTolNm?: number;
}

export interface BellCrankResult {
  valid: boolean;
  reason?: string;
  loadMomentNm: number;
  springMomentNm: number;
  /** Residual moment (springMoment - loadMoment): 0 means level balanced. */
  netMomentNm: number;
  requiredSpringTensionN: number;
  percentError: number;
  isBalanced: boolean;
  /** Visual arm tilt angle in degrees (-12 = load-heavy drop, +12 = spring-heavy pull-up). */
  tiltDeg: number;
  fulcrumRxN: number;
  fulcrumRyN: number;
  fulcrumResultantN: number;
}

/**
 * Evaluates Law of Moments on a 90-deg (or arbitrary angle) Bell Crank Lever (AMRD-05).
 */
export function solveBellCrankLever(input: BellCrankInput): BellCrankResult {
  const leverAngleDeg = input.leverAngleDeg ?? 90;
  const momentTolNm = input.momentTolNm ?? 0.02;

  const invalid = (reason: string): BellCrankResult => ({
    valid: false,
    reason,
    loadMomentNm: 0,
    springMomentNm: 0,
    netMomentNm: 0,
    requiredSpringTensionN: 0,
    percentError: 0,
    isBalanced: false,
    tiltDeg: 0,
    fulcrumRxN: 0,
    fulcrumRyN: 0,
    fulcrumResultantN: 0,
  });

  if (!Number.isFinite(input.springArmLengthM) || input.springArmLengthM <= 0) {
    return invalid('springArmLengthM must be finite and > 0.');
  }
  if (!Number.isFinite(input.springTensionN) || input.springTensionN < 0) {
    return invalid('springTensionN must be finite and >= 0.');
  }
  if (!Number.isFinite(leverAngleDeg) || leverAngleDeg <= 15 || leverAngleDeg >= 165) {
    return invalid('leverAngleDeg must lie strictly within (15, 165) degrees.');
  }
  if (input.loads.length === 0) {
    return invalid('At least one hanging weight is required on the horizontal arm.');
  }

  let totalLoadN = 0;
  let loadMomentNm = 0;
  for (let i = 0; i < input.loads.length; i++) {
    const item = input.loads[i];
    if (!Number.isFinite(item.weightN) || !Number.isFinite(item.distanceM) || item.weightN < 0 || item.distanceM < 0) {
      return invalid(`Invalid bell crank load item at index ${i}.`);
    }
    totalLoadN += item.weightN;
    loadMomentNm += item.weightN * item.distanceM;
  }

  // Horizontal spring balance pulls vertically mounted arm tilted by (90 - leverAngleDeg) from vertical,
  // so effective perpendicular lever arm for a horizontal spring pull is L2 * sin(leverAngleDeg).
  const effSpringArmM = input.springArmLengthM * Math.sin(leverAngleDeg * DEG_TO_RAD);
  const springMomentNm = input.springTensionN * effSpringArmM;
  const requiredSpringTensionN = effSpringArmM > 1e-9 ? loadMomentNm / effSpringArmM : 0;
  const netMomentNm = springMomentNm - loadMomentNm;
  const isBalanced = Math.abs(netMomentNm) <= momentTolNm;

  const percentError =
    requiredSpringTensionN > 1e-9
      ? (Math.abs(input.springTensionN - requiredSpringTensionN) / requiredSpringTensionN) * 100
      : input.springTensionN > 1e-6
        ? 100
        : 0;

  // Smooth tilt response clamped at physical stop limits (+/- 12 deg)
  const scaleMoment = Math.max(0.25, loadMomentNm);
  const rawTilt = (netMomentNm / scaleMoment) * 12;
  const tiltDeg = Math.max(-12, Math.min(12, Math.abs(netMomentNm) <= momentTolNm ? 0 : rawTilt));

  const fulcrumRxN = input.springTensionN;
  const fulcrumRyN = totalLoadN;
  const fulcrumResultantN = Math.hypot(fulcrumRxN, fulcrumRyN);

  return {
    valid: true,
    loadMomentNm,
    springMomentNm,
    netMomentNm,
    requiredSpringTensionN,
    percentError,
    isBalanced,
    tiltDeg,
    fulcrumRxN,
    fulcrumRyN,
    fulcrumResultantN,
  };
}

export interface JibCraneInput {
  /** Hanging load W in Newtons (> 0). */
  loadN: number;
  /** Vertical post length OA in meters (> 0). Anchor A sits at (0, postHeightM) above jib base O(0,0). */
  postHeightM: number;
  /** Jib boom length OB in meters (> 0). */
  jibLengthM: number;
  /** Tie rod length AB in meters (> 0). */
  tieLengthM: number;
}

export interface JibCraneResult {
  valid: boolean;
  reason?: string;
  /** Coordinates in crane plane (meters): O=(0,0), A=(0, postHeightM), B=(apexX, apexY). */
  apexXM: number;
  apexYM: number;
  jibAngleFromHorizDeg: number;
  tieAngleFromHorizDeg: number;
  /** Positive axial force magnitude when Jib pushes out (compression). */
  jibCompressionN: number;
  /** Signed axial force in Jib (negative = compression, positive = tension). */
  jibSignedForceN: number;
  /** Positive axial force magnitude when Tie pulls toward A (tension). */
  tieTensionN: number;
  /** Signed axial force in Tie (positive = tension, negative = compression). */
  tieSignedForceN: number;
  /** Post base/head vertical reaction check: sumFx, sumFy at joint B. */
  equilibriumResidualN: number;
}

/**
 * Solves axial forces in a 2D Jib Crane (AMRD-06) using triangle geometry + 2x2 joint equilibrium.
 * Guards against violated triangle inequalities or collinear vertical posts.
 */
export function solveJibCrane(input: JibCraneInput): JibCraneResult {
  const invalid = (reason: string): JibCraneResult => ({
    valid: false,
    reason,
    apexXM: 0,
    apexYM: 0,
    jibAngleFromHorizDeg: 0,
    tieAngleFromHorizDeg: 0,
    jibCompressionN: 0,
    jibSignedForceN: 0,
    tieTensionN: 0,
    tieSignedForceN: 0,
    equilibriumResidualN: 0,
  });

  const { loadN, postHeightM, jibLengthM, tieLengthM } = input;
  if (
    !Number.isFinite(loadN) ||
    !Number.isFinite(postHeightM) ||
    !Number.isFinite(jibLengthM) ||
    !Number.isFinite(tieLengthM) ||
    loadN <= 0 ||
    postHeightM <= 0 ||
    jibLengthM <= 0 ||
    tieLengthM <= 0
  ) {
    return invalid('All Jib Crane dimensions and loadN must be finite and strictly positive.');
  }

  // Law of cosines at O for triangle O(0,0), A(0,H), B(x,y): tie^2 = H^2 + jib^2 - 2*H*jib*cos(angle_at_O_from_vertical)
  // Thus y_B = (H^2 + jib^2 - tie^2) / (2 * H), and x_B = sqrt(jib^2 - y_B^2).
  const apexYM = (postHeightM * postHeightM + jibLengthM * jibLengthM - tieLengthM * tieLengthM) / (2 * postHeightM);
  const radSq = jibLengthM * jibLengthM - apexYM * apexYM;
  if (radSq <= 1e-8) {
    return invalid('Triangle inequality violated or crane collapsed onto vertical post.');
  }
  const apexXM = Math.sqrt(radSq);

  // Solve joint B equilibrium via DenseMatrixSystem:
  // Jib push along O->B (+C_jib * u_OB) + Tie pull along B->A (+T_tie * u_BA) = (0, W)
  const ux = apexXM / jibLengthM;
  const uy = apexYM / jibLengthM;
  const tx = -apexXM / tieLengthM;
  const ty = (postHeightM - apexYM) / tieLengthM;

  const sys = new DenseMatrixSystem(2);
  sys.add(0, 0, ux);
  sys.add(0, 1, tx);
  sys.add(1, 0, uy);
  sys.add(1, 1, ty);
  sys.addRhs(0, 0);
  sys.addRhs(1, loadN);

  const solved = sys.solve();
  if (!solved.ok) {
    return invalid(`Singular jib crane equilibrium matrix: ${solved.reason ?? 'unknown'}`);
  }

  const jibCompressionN = solved.solution[0];
  const tieTensionN = solved.solution[1];
  const resX = jibCompressionN * ux + tieTensionN * tx;
  const resY = jibCompressionN * uy + tieTensionN * ty - loadN;
  const equilibriumResidualN = Math.hypot(resX, resY);

  return {
    valid: true,
    apexXM,
    apexYM,
    jibAngleFromHorizDeg: Math.atan2(apexYM, apexXM) * RAD_TO_DEG,
    tieAngleFromHorizDeg: Math.atan2(postHeightM - apexYM, apexXM) * RAD_TO_DEG,
    jibCompressionN,
    jibSignedForceN: -jibCompressionN,
    tieTensionN,
    tieSignedForceN: tieTensionN,
    equilibriumResidualN,
  };
}

export interface VectorAlgorithmParityResult {
  codeOk: boolean;
  error?: string;
  userFxN: number;
  userFyN: number;
  userResultantN: number;
  userAngleDeg: number;
  engineFxN: number;
  engineFyN: number;
  engineResultantN: number;
  engineAngleDeg: number;
  matched: boolean;
}

/**
 * Evaluates AMRD-11 user vector formulas and checks full parity against solveCoplanarSystem
 * (ΣFx, ΣFy, resultant R, and cyclic resultant angle — catching sin/cos swaps & radian bugs).
 */
export function evaluateVectorAlgorithmParity(
  forces: readonly CoplanarForceInput[],
  exprs: { fxExpr: string; fyExpr: string; resultantExpr: string; angleExpr: string },
): VectorAlgorithmParityResult {
  const sys = solveCoplanarSystem(forces);
  let userFxN = 0;
  let userFyN = 0;
  for (const f of forces) {
    const ex = evaluateMathExpression(exprs.fxExpr, { F: f.magnitudeN, deg: f.angleDeg });
    if (!ex.ok) {
      return {
        codeOk: false,
        error: ex.error,
        userFxN: 0,
        userFyN: 0,
        userResultantN: 0,
        userAngleDeg: 0,
        engineFxN: sys.sumFxN,
        engineFyN: sys.sumFyN,
        engineResultantN: sys.resultantN,
        engineAngleDeg: sys.resultantAngleDeg,
        matched: false,
      };
    }
    const ey = evaluateMathExpression(exprs.fyExpr, { F: f.magnitudeN, deg: f.angleDeg });
    if (!ey.ok) {
      return {
        codeOk: false,
        error: ey.error,
        userFxN: 0,
        userFyN: 0,
        userResultantN: 0,
        userAngleDeg: 0,
        engineFxN: sys.sumFxN,
        engineFyN: sys.sumFyN,
        engineResultantN: sys.resultantN,
        engineAngleDeg: sys.resultantAngleDeg,
        matched: false,
      };
    }
    userFxN += ex.value;
    userFyN += ey.value;
  }

  const rEval = evaluateMathExpression(exprs.resultantExpr, { sumFx: userFxN, sumFy: userFyN });
  if (!rEval.ok) {
    return {
      codeOk: false,
      error: rEval.error,
      userFxN,
      userFyN,
      userResultantN: 0,
      userAngleDeg: 0,
      engineFxN: sys.sumFxN,
      engineFyN: sys.sumFyN,
      engineResultantN: sys.resultantN,
      engineAngleDeg: sys.resultantAngleDeg,
      matched: false,
    };
  }
  const aEval = evaluateMathExpression(exprs.angleExpr, { sumFx: userFxN, sumFy: userFyN });
  if (!aEval.ok) {
    return {
      codeOk: false,
      error: aEval.error,
      userFxN,
      userFyN,
      userResultantN: rEval.value,
      userAngleDeg: 0,
      engineFxN: sys.sumFxN,
      engineFyN: sys.sumFyN,
      engineResultantN: sys.resultantN,
      engineAngleDeg: sys.resultantAngleDeg,
      matched: false,
    };
  }

  const angleDiff = Math.abs((((aEval.value - sys.resultantAngleDeg) % 360) + 540) % 360 - 180);
  const angleOk = sys.resultantN < 1e-3 || angleDiff < 0.1;
  const matched =
    Math.abs(userFxN - sys.sumFxN) < 1e-3 &&
    Math.abs(userFyN - sys.sumFyN) < 1e-3 &&
    Math.abs(rEval.value - sys.resultantN) < 1e-3 &&
    angleOk;

  return {
    codeOk: true,
    userFxN,
    userFyN,
    userResultantN: rEval.value,
    userAngleDeg: aEval.value,
    engineFxN: sys.sumFxN,
    engineFyN: sys.sumFyN,
    engineResultantN: sys.resultantN,
    engineAngleDeg: sys.resultantAngleDeg,
    matched,
  };
}
