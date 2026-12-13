import { DenseMatrixSystem } from '../circuit/linear_system.js';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export type DHJointType = 'R' | 'P';

export interface DHRowInput {
  id?: string;
  label?: string;
  jointType: DHJointType;
  /** Link length a_i along X_i in meters. */
  aM: number;
  /** Link twist alpha_i about X_i in degrees. */
  alphaDeg: number;
  /** Link offset d_i along Z_{i-1} in meters (joint variable for 'P'). */
  dM: number;
  /** Joint angle theta_i about Z_{i-1} in degrees (joint variable for 'R'). */
  thetaDeg: number;
  minVar?: number;
  maxVar?: number;
}

export type Vec3 = [number, number, number];
/** Row-major 4x4 homogeneous transform matrix. */
export type Mat4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

export interface DHFrame {
  index: number;
  label: string;
  matrix: Mat4;
  origin: Vec3;
  xAxis: Vec3;
  yAxis: Vec3;
  zAxis: Vec3;
}

export interface ForwardKinematicsResult {
  valid: boolean;
  reason?: string;
  rows: DHRowInput[];
  /** Individual link transforms A_1 .. A_n. */
  linkTransforms: Mat4[];
  /** Cumulative base-to-frame transforms T_0^0 (world base) through T_0^n (end-effector). */
  frames: DHFrame[];
  endEffectorPos: Vec3;
  /** Roll(X)-Pitch(Y)-Yaw(Z) Euler angles (extrinsic XYZ / intrinsic ZYX) in degrees. */
  endEffectorRpyDeg: Vec3;
  /** 6 x N geometric Jacobian (row-major 6 rows: [vx; vy; vz; wx; wy; wz]). */
  jacobian: number[][];
  withinLimits: boolean;
  limitViolations: string[];
}

export type RobotPresetId =
  | 'planar_2r'
  | 'planar_3r'
  | 'articulated_3r'
  | 'scara_rrpr'
  | 'stanford_6dof'
  | 'puma_6r';

export interface RobotPresetSpec {
  id: RobotPresetId;
  name: string;
  description: string;
  rows: DHRowInput[];
}

export const ROBOT_DH_PRESETS: Record<RobotPresetId, RobotPresetSpec> = {
  planar_2r: {
    id: 'planar_2r',
    name: '2-DOF Planar RR Arm',
    description: 'Classic 2R planar manipulator in XY plane (a1=0.40 m, a2=0.30 m).',
    rows: [
      { id: 'J1', label: 'Base Shoulder', jointType: 'R', aM: 0.4, alphaDeg: 0, dM: 0, thetaDeg: 30, minVar: -175, maxVar: 175 },
      { id: 'J2', label: 'Elbow', jointType: 'R', aM: 0.3, alphaDeg: 0, dM: 0, thetaDeg: 45, minVar: -165, maxVar: 165 },
    ],
  },
  planar_3r: {
    id: 'planar_3r',
    name: '3-DOF Planar RRR Arm',
    description: 'Redundant 3R planar manipulator in XY plane (0.35 / 0.28 / 0.18 m).',
    rows: [
      { id: 'J1', label: 'Shoulder', jointType: 'R', aM: 0.35, alphaDeg: 0, dM: 0, thetaDeg: 25, minVar: -175, maxVar: 175 },
      { id: 'J2', label: 'Elbow', jointType: 'R', aM: 0.28, alphaDeg: 0, dM: 0, thetaDeg: 35, minVar: -165, maxVar: 165 },
      { id: 'J3', label: 'Wrist', jointType: 'R', aM: 0.18, alphaDeg: 0, dM: 0, thetaDeg: -20, minVar: -165, maxVar: 165 },
    ],
  },
  articulated_3r: {
    id: 'articulated_3r',
    name: '3-DOF Spatial Articulated Arm',
    description: 'Rotating waist + shoulder elevation + elbow pitch in 3D space.',
    rows: [
      { id: 'J1', label: 'Waist Yaw', jointType: 'R', aM: 0, alphaDeg: 90, dM: 0.25, thetaDeg: 30, minVar: -180, maxVar: 180 },
      { id: 'J2', label: 'Shoulder', jointType: 'R', aM: 0.36, alphaDeg: 0, dM: 0, thetaDeg: 35, minVar: -120, maxVar: 160 },
      { id: 'J3', label: 'Elbow', jointType: 'R', aM: 0.30, alphaDeg: 0, dM: 0, thetaDeg: -45, minVar: -155, maxVar: 155 },
    ],
  },
  scara_rrpr: {
    id: 'scara_rrpr',
    name: '4-DOF SCARA (RRPR)',
    description: 'Horizontal assembly robot with vertical Z-quill prismatic joint.',
    rows: [
      { id: 'J1', label: 'Base R1', jointType: 'R', aM: 0.35, alphaDeg: 0, dM: 0.30, thetaDeg: 20, minVar: -150, maxVar: 150 },
      { id: 'J2', label: 'Arm R2', jointType: 'R', aM: 0.25, alphaDeg: 180, dM: 0, thetaDeg: -40, minVar: -150, maxVar: 150 },
      { id: 'J3', label: 'Quill P3', jointType: 'P', aM: 0, alphaDeg: 0, dM: 0.12, thetaDeg: 0, minVar: 0.02, maxVar: 0.25 },
      { id: 'J4', label: 'Tool Roll', jointType: 'R', aM: 0, alphaDeg: 0, dM: 0.05, thetaDeg: 15, minVar: -180, maxVar: 180 },
    ],
  },
  stanford_6dof: {
    id: 'stanford_6dof',
    name: '6-DOF Stanford Arm (RRPRRR)',
    description: 'Classic prismatic-boom spherical manipulator from RoboAnalyzer library.',
    rows: [
      { id: 'J1', label: 'Base', jointType: 'R', aM: 0, alphaDeg: -90, dM: 0.30, thetaDeg: 20, minVar: -170, maxVar: 170 },
      { id: 'J2', label: 'Shoulder', jointType: 'R', aM: 0, alphaDeg: 90, dM: 0.12, thetaDeg: 60, minVar: -135, maxVar: 135 },
      { id: 'J3', label: 'Prismatic Boom', jointType: 'P', aM: 0, alphaDeg: 0, dM: 0.42, thetaDeg: 0, minVar: 0.15, maxVar: 0.70 },
      { id: 'J4', label: 'Wrist Roll', jointType: 'R', aM: 0, alphaDeg: -90, dM: 0, thetaDeg: 15, minVar: -170, maxVar: 170 },
      { id: 'J5', label: 'Wrist Pitch', jointType: 'R', aM: 0, alphaDeg: 90, dM: 0, thetaDeg: 35, minVar: -120, maxVar: 120 },
      { id: 'J6', label: 'Flange', jointType: 'R', aM: 0, alphaDeg: 0, dM: 0.10, thetaDeg: 0, minVar: -180, maxVar: 180 },
    ],
  },
  puma_6r: {
    id: 'puma_6r',
    name: '6-DOF PUMA-Style Articulated Arm',
    description: 'Standard 6R spherical-wrist industrial arm (RoboAnalyzer reference DH).',
    rows: [
      { id: 'J1', label: 'Waist', jointType: 'R', aM: 0, alphaDeg: 90, dM: 0.32, thetaDeg: 25, minVar: -160, maxVar: 160 },
      { id: 'J2', label: 'Shoulder', jointType: 'R', aM: 0.36, alphaDeg: 0, dM: 0, thetaDeg: 40, minVar: -135, maxVar: 135 },
      { id: 'J3', label: 'Elbow', jointType: 'R', aM: 0.04, alphaDeg: 90, dM: 0.10, thetaDeg: -35, minVar: -150, maxVar: 150 },
      { id: 'J4', label: 'Forearm Roll', jointType: 'R', aM: 0, alphaDeg: -90, dM: 0.32, thetaDeg: 10, minVar: -170, maxVar: 170 },
      { id: 'J5', label: 'Wrist Pitch', jointType: 'R', aM: 0, alphaDeg: 90, dM: 0, thetaDeg: 30, minVar: -120, maxVar: 120 },
      { id: 'J6', label: 'Flange', jointType: 'R', aM: 0, alphaDeg: 0, dM: 0.08, thetaDeg: 0, minVar: -180, maxVar: 180 },
    ],
  },
};

function identityMat4(): Mat4 {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
}

export function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] =
        a[r * 4 + 0] * b[0 + c] +
        a[r * 4 + 1] * b[4 + c] +
        a[r * 4 + 2] * b[8 + c] +
        a[r * 4 + 3] * b[12 + c];
    }
  }
  return out as Mat4;
}

/**
 * Standard Denavit-Hartenberg homogeneous transform A_i = Rz(theta) * Tz(d) * Tx(a) * Rx(alpha).
 */
export function buildStandardDHMatrix(row: Pick<DHRowInput, 'aM' | 'alphaDeg' | 'dM' | 'thetaDeg'>): Mat4 {
  const th = row.thetaDeg * DEG_TO_RAD;
  const al = row.alphaDeg * DEG_TO_RAD;
  const cTh = Math.cos(th);
  const sTh = Math.sin(th);
  const cAl = Math.cos(al);
  const sAl = Math.sin(al);
  return [
    cTh, -sTh * cAl, sTh * sAl, row.aM * cTh,
    sTh, cTh * cAl, -cTh * sAl, row.aM * sTh,
    0, sAl, cAl, row.dM,
    0, 0, 0, 1,
  ];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function extractFrame(index: number, label: string, m: Mat4): DHFrame {
  return {
    index,
    label,
    matrix: m,
    origin: [m[3], m[7], m[11]],
    xAxis: [m[0], m[4], m[8]],
    yAxis: [m[1], m[5], m[9]],
    zAxis: [m[2], m[6], m[10]],
  };
}

function rotationToRpyDeg(m: Mat4): Vec3 {
  // R = Rz(yaw) * Ry(pitch) * Rx(roll)
  const sy = -m[8];
  const clampedSy = Math.max(-1, Math.min(1, sy));
  const pitch = Math.asin(clampedSy);
  let roll: number;
  let yaw: number;
  if (Math.abs(Math.abs(clampedSy) - 1) > 1e-12) {
    roll = Math.atan2(m[9], m[10]);
    yaw = Math.atan2(m[4], m[0]);
  } else {
    // Gimbal lock: roll + yaw coupled
    roll = 0;
    yaw = Math.atan2(-m[1], m[5]);
  }
  return [roll * RAD_TO_DEG, pitch * RAD_TO_DEG, yaw * RAD_TO_DEG];
}

/**
 * Evaluates full forward kinematics T_0^i, end-effector pose, limits, and 6 x N geometric Jacobian (AMRD-10).
 */
export function solveForwardKinematics(
  rowsInput: readonly DHRowInput[],
  jointVarsOverride?: readonly number[],
): ForwardKinematicsResult {
  const invalid = (reason: string): ForwardKinematicsResult => ({
    valid: false,
    reason,
    rows: [],
    linkTransforms: [],
    frames: [],
    endEffectorPos: [0, 0, 0],
    endEffectorRpyDeg: [0, 0, 0],
    jacobian: [[], [], [], [], [], []],
    withinLimits: false,
    limitViolations: [],
  });

  if (rowsInput.length === 0) {
    return invalid('At least one D-H row is required.');
  }
  if (jointVarsOverride !== undefined && jointVarsOverride.length !== rowsInput.length) {
    return invalid('jointVarsOverride length does not match D-H row count.');
  }

  const rows: DHRowInput[] = [];
  const limitViolations: string[] = [];

  for (let i = 0; i < rowsInput.length; i++) {
    const r = rowsInput[i];
    if (
      !Number.isFinite(r.aM) ||
      !Number.isFinite(r.alphaDeg) ||
      !Number.isFinite(r.dM) ||
      !Number.isFinite(r.thetaDeg)
    ) {
      return invalid(`Non-finite D-H parameters in row ${i + 1}.`);
    }
    const q = jointVarsOverride !== undefined ? jointVarsOverride[i] : r.jointType === 'R' ? r.thetaDeg : r.dM;
    if (!Number.isFinite(q)) {
      return invalid(`Non-finite joint variable override at joint ${i + 1}.`);
    }

    const rowCopy: DHRowInput = {
      ...r,
      thetaDeg: r.jointType === 'R' ? q : r.thetaDeg,
      dM: r.jointType === 'P' ? q : r.dM,
    };
    rows.push(rowCopy);

    const idLabel = r.id ?? `J${i + 1}`;
    if (r.minVar !== undefined && q < r.minVar - 1e-6) {
      limitViolations.push(`${idLabel} below min limit (${q.toFixed(2)} < ${r.minVar})`);
    }
    if (r.maxVar !== undefined && q > r.maxVar + 1e-6) {
      limitViolations.push(`${idLabel} above max limit (${q.toFixed(2)} > ${r.maxVar})`);
    }
  }

  const linkTransforms: Mat4[] = [];
  const frames: DHFrame[] = [extractFrame(0, 'Base {0}', identityMat4())];
  let current = identityMat4();

  for (let i = 0; i < rows.length; i++) {
    const ai = buildStandardDHMatrix(rows[i]);
    linkTransforms.push(ai);
    current = multiplyMat4(current, ai);
    frames.push(extractFrame(i + 1, rows[i].label ?? rows[i].id ?? `Frame {${i + 1}}`, current));
  }

  const endFrame = frames[frames.length - 1];
  const pEnd = endFrame.origin;
  const jacobian: number[][] = [[], [], [], [], [], []];

  for (let i = 0; i < rows.length; i++) {
    const prev = frames[i];
    if (rows[i].jointType === 'R') {
      const rVec: Vec3 = [
        pEnd[0] - prev.origin[0],
        pEnd[1] - prev.origin[1],
        pEnd[2] - prev.origin[2],
      ];
      const vCol = cross(prev.zAxis, rVec);
      jacobian[0].push(vCol[0]);
      jacobian[1].push(vCol[1]);
      jacobian[2].push(vCol[2]);
      jacobian[3].push(prev.zAxis[0]);
      jacobian[4].push(prev.zAxis[1]);
      jacobian[5].push(prev.zAxis[2]);
    } else {
      jacobian[0].push(prev.zAxis[0]);
      jacobian[1].push(prev.zAxis[1]);
      jacobian[2].push(prev.zAxis[2]);
      jacobian[3].push(0);
      jacobian[4].push(0);
      jacobian[5].push(0);
    }
  }

  return {
    valid: true,
    rows,
    linkTransforms,
    frames,
    endEffectorPos: pEnd,
    endEffectorRpyDeg: rotationToRpyDeg(endFrame.matrix),
    jacobian,
    withinLimits: limitViolations.length === 0,
    limitViolations,
  };
}

export interface Planar2RIKResult {
  valid: boolean;
  reachable: boolean;
  reason?: string;
  theta1Deg: number;
  theta2Deg: number;
  endEffectorPos: Vec3;
  posErrorM: number;
}

/**
 * Closed-form analytical Inverse Kinematics for a 2R Planar arm (AMRD-10).
 */
export function solve2RPlanarIK(
  a1M: number,
  a2M: number,
  targetX: number,
  targetY: number,
  elbow: 'down' | 'up' = 'down',
): Planar2RIKResult {
  if (!Number.isFinite(a1M) || !Number.isFinite(a2M) || !Number.isFinite(targetX) || !Number.isFinite(targetY) || a1M <= 0 || a2M <= 0) {
    return {
      valid: false,
      reachable: false,
      reason: 'Link lengths must be positive and coordinates finite.',
      theta1Deg: 0,
      theta2Deg: 0,
      endEffectorPos: [0, 0, 0],
      posErrorM: Infinity,
    };
  }

  const r = Math.hypot(targetX, targetY);
  const rMax = a1M + a2M;
  const rMin = Math.abs(a1M - a2M);
  const reachable = r <= rMax + 1e-6 && r >= rMin - 1e-6;

  // Clamp coordinates into workspace annulus when unreachable so arm stretches gracefully toward target
  let effX = targetX;
  let effY = targetY;
  if (r > rMax && r > 1e-12) {
    effX = (targetX / r) * rMax;
    effY = (targetY / r) * rMax;
  } else if (r < rMin) {
    const dirX = r > 1e-12 ? targetX / r : 1;
    const dirY = r > 1e-12 ? targetY / r : 0;
    effX = dirX * rMin;
    effY = dirY * rMin;
  }

  const rEffSq = effX * effX + effY * effY;
  const rawCosQ2 = (rEffSq - a1M * a1M - a2M * a2M) / (2 * a1M * a2M);
  const cosQ2 = Math.max(-1, Math.min(1, rawCosQ2));
  const q2Rad = (elbow === 'down' ? 1 : -1) * Math.acos(cosQ2);
  const q1Rad = Math.atan2(effY, effX) - Math.atan2(a2M * Math.sin(q2Rad), a1M + a2M * Math.cos(q2Rad));

  const theta1Deg = q1Rad * RAD_TO_DEG;
  const theta2Deg = q2Rad * RAD_TO_DEG;
  const fk = solveForwardKinematics([
    { jointType: 'R', aM: a1M, alphaDeg: 0, dM: 0, thetaDeg: theta1Deg },
    { jointType: 'R', aM: a2M, alphaDeg: 0, dM: 0, thetaDeg: theta2Deg },
  ]);
  const posErrorM = Math.hypot(fk.endEffectorPos[0] - targetX, fk.endEffectorPos[1] - targetY);

  return {
    valid: true,
    reachable,
    reason: reachable
      ? undefined
      : `Target radius ${r.toFixed(3)} m lies outside workspace annulus [${rMin.toFixed(3)}, ${rMax.toFixed(3)}] m.`,
    theta1Deg,
    theta2Deg,
    endEffectorPos: fk.endEffectorPos,
    posErrorM,
  };
}

export interface NumericalIKTarget {
  position: Vec3;
  /** Optional desired end-effector RPY orientation (degrees) for >= 6-DOF full pose IK. */
  rpyDeg?: Vec3;
}

export interface NumericalIKOptions {
  maxIterations?: number;
  posTolM?: number;
  rotTolRad?: number;
  dampingLambda?: number;
  respectLimits?: boolean;
}

export interface NumericalIKResult {
  valid: boolean;
  reachable: boolean;
  reason?: string;
  jointVars: number[];
  fk: ForwardKinematicsResult;
  posErrorM: number;
  rotErrorRad: number;
  iterations: number;
}

function rpyDegToRotationColumns(rpyDeg: Vec3): [Vec3, Vec3, Vec3] {
  const rx = rpyDeg[0] * DEG_TO_RAD;
  const ry = rpyDeg[1] * DEG_TO_RAD;
  const rz = rpyDeg[2] * DEG_TO_RAD;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  const n: Vec3 = [cz * cy, sz * cy, -sy];
  const s: Vec3 = [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx];
  const a: Vec3 = [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx];
  return [n, s, a];
}

function wrapAngleSignedDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * Solves Damped Least Squares (Levenberg-Marquardt) IK for arbitrary N-DOF D-H manipulators (AMRD-10).
 * Reuses DenseMatrixSystem and cleanly separates radian revolute steps vs meter prismatic steps.
 */
export function solveInverseKinematics(
  rowsInput: readonly DHRowInput[],
  target: NumericalIKTarget,
  options: NumericalIKOptions = {},
): NumericalIKResult {
  const maxIter = options.maxIterations ?? 220;
  const posTolM = options.posTolM ?? 1e-6;
  const rotTolRad = options.rotTolRad ?? 1e-5;
  const baseLambda = options.dampingLambda ?? 0.015;
  const respectLimits = options.respectLimits ?? true;

  const invalid = (reason: string): NumericalIKResult => ({
    valid: false,
    reachable: false,
    reason,
    jointVars: [],
    fk: solveForwardKinematics(rowsInput),
    posErrorM: Infinity,
    rotErrorRad: 0,
    iterations: 0,
  });

  const baseFk = solveForwardKinematics(rowsInput);
  if (!baseFk.valid) {
    return invalid(baseFk.reason ?? 'Invalid D-H rows.');
  }
  if (!target.position.every(Number.isFinite)) {
    return invalid('Target position coordinates must be finite.');
  }
  const useOrientation = target.rpyDeg !== undefined && rowsInput.length >= 6;
  if (target.rpyDeg && !target.rpyDeg.every(Number.isFinite)) {
    return invalid('Target RPY angles must be finite.');
  }

  const desiredCols = useOrientation && target.rpyDeg ? rpyDegToRotationColumns(target.rpyDeg) : null;
  const taskDim = useOrientation ? 6 : 3;

  const computePoseError = (fkState: ForwardKinematicsResult): { errVec: number[]; posErr: number; rotErr: number } => {
    const pCur = fkState.endEffectorPos;
    const errVec: number[] = [
      target.position[0] - pCur[0],
      target.position[1] - pCur[1],
      target.position[2] - pCur[2],
    ];
    const posErr = Math.hypot(errVec[0], errVec[1], errVec[2]);
    let rotErr = 0;

    if (desiredCols) {
      const endF = fkState.frames[fkState.frames.length - 1];
      const nc = endF.xAxis;
      const sc = endF.yAxis;
      const ac = endF.zAxis;
      const nd = desiredCols[0];
      const sd = desiredCols[1];
      const ad = desiredCols[2];

      // Exact geodesic SO(3) angle via tr(R_des * R_cur^T) = nc.nd + sc.sd + ac.ad
      const trace =
        nc[0] * nd[0] + nc[1] * nd[1] + nc[2] * nd[2] +
        sc[0] * sd[0] + sc[1] * sd[1] + sc[2] * sd[2] +
        ac[0] * ad[0] + ac[1] * ad[1] + ac[2] * ad[2];
      const cosTheta = Math.max(-1, Math.min(1, 0.5 * (trace - 1)));
      rotErr = Math.acos(cosTheta);

      const cN = cross(nc, nd);
      const cS = cross(sc, sd);
      const cA = cross(ac, ad);
      let rx = 0.5 * (cN[0] + cS[0] + cA[0]);
      let ry = 0.5 * (cN[1] + cS[1] + cA[1]);
      let rz = 0.5 * (cN[2] + cS[2] + cA[2]);

      if (cosTheta < -0.99) {
        // Near pi saddle where sin(theta) -> 0: extract unit eigenvector from columns of (R_des * R_cur^T + I)
        const rDeltaPlusI: Vec3[] = [
          [nd[0] * nc[0] + sd[0] * sc[0] + ad[0] * ac[0] + 1, nd[1] * nc[0] + sd[1] * sc[0] + ad[1] * ac[0], nd[2] * nc[0] + sd[2] * sc[0] + ad[2] * ac[0]],
          [nd[0] * nc[1] + sd[0] * sc[1] + ad[0] * ac[1], nd[1] * nc[1] + sd[1] * sc[1] + ad[1] * ac[1] + 1, nd[2] * nc[1] + sd[2] * sc[1] + ad[2] * ac[1]],
          [nd[0] * nc[2] + sd[0] * sc[2] + ad[0] * ac[2], nd[1] * nc[2] + sd[1] * sc[2] + ad[1] * ac[2], nd[2] * nc[2] + sd[2] * sc[2] + ad[2] * ac[2] + 1],
        ];
        let bestCol = rDeltaPlusI[0];
        let bestNormSq = bestCol[0] * bestCol[0] + bestCol[1] * bestCol[1] + bestCol[2] * bestCol[2];
        for (let k = 1; k < 3; k++) {
          const col = rDeltaPlusI[k];
          const nSq = col[0] * col[0] + col[1] * col[1] + col[2] * col[2];
          if (nSq > bestNormSq) {
            bestNormSq = nSq;
            bestCol = col;
          }
        }
        const axisNorm = Math.sqrt(bestNormSq);
        if (axisNorm > 1e-9) {
          const scale = rotErr / axisNorm;
          rx = bestCol[0] * scale;
          ry = bestCol[1] * scale;
          rz = bestCol[2] * scale;
        }
      }
      errVec.push(rx, ry, rz);
    }

    return { errVec, posErr, rotErr };
  };

  const attemptFromSeed = (seedVars: number[]): { vars: number[]; fk: ForwardKinematicsResult; posErr: number; rotErr: number; iter: number } => {
    const q = [...seedVars];
    let iter = 0;
    let fk = solveForwardKinematics(rowsInput, q);

    for (; iter < maxIter; iter++) {
      fk = solveForwardKinematics(rowsInput, q);
      const { errVec, posErr, rotErr } = computePoseError(fk);

      if (posErr <= posTolM && (!useOrientation || rotErr <= rotTolRad)) {
        return { vars: q, fk, posErr, rotErr, iter };
      }

      // Build (J * J^T + lambda^2 * I) y = errVec using shared DenseMatrixSystem
      const sys = new DenseMatrixSystem(taskDim);
      const lambdaSq = baseLambda * baseLambda;
      for (let r = 0; r < taskDim; r++) {
        sys.addRhs(r, errVec[r]);
        sys.add(r, r, lambdaSq);
        for (let c = 0; c < taskDim; c++) {
          let sum = 0;
          for (let j = 0; j < rowsInput.length; j++) {
            sum += fk.jacobian[r][j] * fk.jacobian[c][j];
          }
          sys.add(r, c, sum);
        }
      }

      const solved = sys.solve();
      if (!solved.ok) break;

      // dq = J^T * y (step clamped smoothly to prevent divergence near boundaries)
      for (let j = 0; j < rowsInput.length; j++) {
        let dq = 0;
        for (let r = 0; r < taskDim; r++) {
          dq += fk.jacobian[r][j] * solved.solution[r];
        }
        const row = rowsInput[j];
        if (row.jointType === 'R') {
          const stepDeg = Math.max(-20, Math.min(20, dq * RAD_TO_DEG));
          const hasFiniteStop =
            respectLimits && (row.minVar !== undefined || row.maxVar !== undefined);
          if (hasFiniteStop) {
            let nextDeg = q[j] + stepDeg;
            if (row.minVar !== undefined) nextDeg = Math.max(row.minVar, nextDeg);
            if (row.maxVar !== undefined) nextDeg = Math.min(row.maxVar, nextDeg);
            q[j] = nextDeg;
          } else {
            q[j] = wrapAngleSignedDeg(q[j] + stepDeg);
          }
        } else {
          const stepM = Math.max(-0.08, Math.min(0.08, dq));
          let nextD = q[j] + stepM;
          if (respectLimits) {
            if (row.minVar !== undefined) nextD = Math.max(row.minVar, nextD);
            if (row.maxVar !== undefined) nextD = Math.min(row.maxVar, nextD);
          }
          q[j] = nextD;
        }
      }
    }

    fk = solveForwardKinematics(rowsInput, q);
    const { posErr, rotErr } = computePoseError(fk);
    return { vars: q, fk, posErr, rotErr, iter };
  };

  const currentSeed = rowsInput.map((r) => (r.jointType === 'R' ? r.thetaDeg : r.dM));
  let best = attemptFromSeed(currentSeed);

  // If stalled at a straight-arm / singular pose, retry once from an offset elbow seed
  if (best.posErr > posTolM || (useOrientation && best.rotErr > rotTolRad)) {
    const nudgedSeed = rowsInput.map((r, idx) => {
      if (r.jointType === 'P') return r.dM;
      const base = idx % 2 === 0 ? 22 : -38;
      const lo = respectLimits && r.minVar !== undefined ? r.minVar : -180;
      const hi = respectLimits && r.maxVar !== undefined ? r.maxVar : 180;
      return Math.max(lo, Math.min(hi, base));
    });
    const retry = attemptFromSeed(nudgedSeed);
    if (retry.posErr + retry.rotErr < best.posErr + best.rotErr) {
      best = retry;
    }
  }

  const reachable = best.posErr <= posTolM && (!useOrientation || best.rotErr <= rotTolRad);
  return {
    valid: true,
    reachable,
    reason: reachable
      ? undefined
      : `Target outside reachable/limit workspace (residual pos=${(best.posErr * 1000).toFixed(2)} mm).`,
    jointVars: best.vars,
    fk: best.fk,
    posErrorM: best.posErr,
    rotErrorRad: best.rotErr,
    iterations: best.iter,
  };
}
