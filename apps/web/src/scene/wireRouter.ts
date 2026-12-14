import * as THREE from 'three';

export interface WireTerminalPose {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  isBreadboard?: boolean;
}

export interface ChassisObstacle {
  id: string;
  box: THREE.Box3;
  /** Optional local OBB bounds + world-to-local matrix for rotated cabinets (exact non-bloated hull). */
  localBox?: THREE.Box3;
  invMatrix?: THREE.Matrix4;
  /** Low flat trays/boards (like breadboards or decade trays) over which short bridges may arch safely. */
  allowTopPass?: boolean;
  /** Compact component mounted on a breadboard matrix so crossing leads arch over its body. */
  isComponent?: boolean;
}

export interface BenchWireInput {
  id: string;
  a: WireTerminalPose;
  b: WireTerminalPose;
  radius?: number;
}

const DESK_REST_Y = 0.135;
const MARGIN = 0.15;
const TMP_LOCAL = new THREE.Vector3();

/**
 * Resolves whether a 3D point lies inside an obstacle box padded by safety margin.
 */
export function pointHitsAnyObstacle(
  pt: THREE.Vector3,
  obstacles: ChassisObstacle[],
  margin = MARGIN,
): ChassisObstacle | null {
  for (const obs of obstacles) {
    if (obs.localBox && obs.invMatrix) {
      TMP_LOCAL.copy(pt).applyMatrix4(obs.invMatrix);
      if (
        TMP_LOCAL.x >= obs.localBox.min.x - margin &&
        TMP_LOCAL.x <= obs.localBox.max.x + margin &&
        TMP_LOCAL.y >= obs.localBox.min.y - margin &&
        TMP_LOCAL.y <= obs.localBox.max.y + margin &&
        TMP_LOCAL.z >= obs.localBox.min.z - margin &&
        TMP_LOCAL.z <= obs.localBox.max.z + margin
      ) {
        return obs;
      }
      continue;
    }
    if (
      pt.x >= obs.box.min.x - margin &&
      pt.x <= obs.box.max.x + margin &&
      pt.y >= obs.box.min.y - margin &&
      pt.y <= obs.box.max.y + margin &&
      pt.z >= obs.box.min.z - margin &&
      pt.z <= obs.box.max.z + margin
    ) {
      return obs;
    }
  }
  return null;
}

/**
 * Checks whether any sampled point along the interior segment [t=0.075..0.925] of a curve
 * penetrates an equipment chassis Box3. Used both for runtime routing checks and automated tests.
 */
export function findCurveCollisions(
  curve: THREE.Curve<THREE.Vector3>,
  obstacles: ChassisObstacle[],
  samples = 40,
): Array<{ t: number; obstacleId: string; point: THREE.Vector3 }> {
  const solidObs = obstacles.filter((o) => !o.isComponent);
  const hits: Array<{ t: number; obstacleId: string; point: THREE.Vector3 }> = [];
  for (let i = 3; i <= samples - 3; i++) {
    const t = i / samples;
    const pt = curve.getPoint(t);
    const hit = pointHitsAnyObstacle(pt, solidObs, 0.04);
    if (hit) {
      hits.push({ t, obstacleId: hit.id, point: pt });
    }
  }
  return hits;
}

/** Exact Ericson closed-form closest points between 3D line segments [p1,q1] and [p2,q2]. */
function closestPointsBetweenSegments(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3,
  c1: THREE.Vector3,
  c2: THREE.Vector3,
): { dSq: number; s: number; t: number } {
  const d1x = q1.x - p1.x;
  const d1y = q1.y - p1.y;
  const d1z = q1.z - p1.z;
  const d2x = q2.x - p2.x;
  const d2y = q2.y - p2.y;
  const d2z = q2.z - p2.z;
  const rx = p1.x - p2.x;
  const ry = p1.y - p2.y;
  const rz = p1.z - p2.z;

  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;

  let s = 0;
  let t = 0;
  if (a <= 1e-8 && e <= 1e-8) {
    c1.copy(p1);
    c2.copy(p2);
    return { dSq: c1.distanceToSquared(c2), s: 0, t: 0 };
  }
  if (a <= 1e-8) {
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-8) {
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      s = denom !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }
  c1.set(p1.x + d1x * s, p1.y + d1y * s, p1.z + d1z * s);
  c2.set(p2.x + d2x * t, p2.y + d2y * t, p2.z + d2z * t);
  return { dSq: c1.distanceToSquared(c2), s, t };
}

/**
 * Checks every pair of routed wires across their interior spans for 3D capsule overlaps.
 * Shared/pin-adjacent socket regions (endpoints < 0.06 apart) are excluded only within 0.14 of that joint.
 */
export function findWireToWireCollisions(
  wires: Array<{ id: string; curve: THREE.Curve<THREE.Vector3>; radius?: number }>,
  samples = 36,
  minClearance = 0.002,
): Array<{ wireA: string; wireB: string; tA: number; tB: number; dist: number; required: number }> {
  const polylines = wires.map((w) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= samples; i++) {
      pts.push(w.curve.getPoint(i / samples));
    }
    return {
      id: w.id,
      r: w.radius ?? 0.021,
      pts,
      p0: pts[0],
      p1: pts[pts.length - 1],
    };
  });

  const cA = new THREE.Vector3();
  const cB = new THREE.Vector3();
  const hits: Array<{ wireA: string; wireB: string; tA: number; tB: number; dist: number; required: number }> = [];

  for (let u = 0; u < polylines.length; u++) {
    const A = polylines[u];
    for (let v = u + 1; v < polylines.length; v++) {
      const B = polylines[v];
      const req = A.r + B.r + minClearance;
      const shareStart =
        A.p0.distanceToSquared(B.p0) < 0.004 || A.p0.distanceToSquared(B.p1) < 0.004;
      const shareEnd =
        A.p1.distanceToSquared(B.p0) < 0.004 || A.p1.distanceToSquared(B.p1) < 0.004;

      let bestDist = Infinity;
      let bestHit: { tA: number; tB: number; dist: number } | null = null;
      for (let i = 2; i < samples - 2; i++) {
        if (shareStart && i < 5) continue;
        if (shareEnd && i > samples - 5) continue;
        for (let j = 2; j < samples - 2; j++) {
          const { dSq } = closestPointsBetweenSegments(
            A.pts[i],
            A.pts[i + 1],
            B.pts[j],
            B.pts[j + 1],
            cA,
            cB,
          );
          if (dSq < req * req) {
            if (
              (cA.distanceToSquared(B.p0) < 0.022 && A.p0.distanceToSquared(B.p0) < 0.005) ||
              (cA.distanceToSquared(B.p1) < 0.022 && A.p1.distanceToSquared(B.p1) < 0.005)
            ) {
              continue;
            }
            const d = Math.sqrt(dSq);
            if (d < bestDist) {
              bestDist = d;
              bestHit = { tA: (i + 0.5) / samples, tB: (j + 0.5) / samples, dist: d };
            }
          }
        }
      }
      if (bestHit) {
        hits.push({
          wireA: A.id,
          wireB: B.id,
          tA: bestHit.tA,
          tB: bestHit.tB,
          dist: bestHit.dist,
          required: req,
        });
      }
    }
  }
  return hits;
}

/** Finds closest piecewise chord segment `[i..i+1]` so emergency lifts always insert monotonically in path order. */
function findNearestSegmentIndex(pts: THREE.Vector3[], q: THREE.Vector3): number {
  let bestIdx = 0;
  let bestDistSq = Infinity;
  const seg = new THREE.Vector3();
  const toQ = new THREE.Vector3();
  const proj = new THREE.Vector3();
  for (let i = 0; i < pts.length - 1; i++) {
    seg.subVectors(pts[i + 1], pts[i]);
    const lenSq = seg.lengthSq();
    const u = lenSq > 1e-8 ? Math.max(0, Math.min(1, toQ.subVectors(q, pts[i]).dot(seg) / lenSq)) : 0;
    proj.copy(pts[i]).addScaledVector(seg, u);
    const dSq = proj.distanceToSquared(q);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Pushes a waypoint safely clear of opaque chassis hulls strictly forward onto the open bench apron
 * (+Z) or, for low-profile `allowTopPass` trays only, comfortably above the tray surface.
 */
function clearWaypoint(pt: THREE.Vector3, obstacles: ChassisObstacle[]): THREE.Vector3 {
  const out = pt.clone();
  for (let pass = 0; pass < 4; pass++) {
    const hit = pointHitsAnyObstacle(out, obstacles, MARGIN);
    if (!hit) break;
    if (hit.allowTopPass) {
      out.y = Math.max(out.y, hit.box.max.y + MARGIN + 0.14);
    } else {
      const distFront = hit.box.max.z + MARGIN + 0.2 - out.z;
      const distRight = hit.box.max.x + MARGIN + 0.18 - out.x;
      const distLeft = out.x - (hit.box.min.x - MARGIN - 0.18);
      if (out.z >= hit.box.min.z + 0.15 || distFront <= Math.min(distLeft, distRight) + 0.35) {
        out.z = Math.max(out.z, hit.box.max.z + MARGIN + 0.2);
      } else if (distLeft < distRight) {
        out.x = hit.box.min.x - MARGIN - 0.18;
      } else {
        out.x = hit.box.max.x + MARGIN + 0.18;
      }
      out.y = Math.max(DESK_REST_Y, Math.min(out.y, 0.34));
    }
  }
  out.y = Math.max(DESK_REST_Y, out.y);
  return out;
}

/**
 * Computes the unobstructed +Z bench corridor depth across `[xA, xB]`, skirting in front of
 * any opaque cabinet AND desk-height obstacles overlapping the horizontal sweep.
 */
function corridorZForSpan(
  xA: number,
  xB: number,
  baseZ: number,
  obstacles: ChassisObstacle[],
  includeAllowTopPass = false,
): number {
  const minX = Math.min(xA, xB) - 0.2;
  const maxX = Math.max(xA, xB) + 0.2;
  let safeZ = baseZ;
  for (const obs of obstacles) {
    if (obs.allowTopPass && !includeAllowTopPass) continue;
    const xOverlap = obs.box.max.x >= minX && obs.box.min.x <= maxX;
    const zBlock = obs.box.max.z + MARGIN + 0.2 > safeZ && obs.box.min.z - MARGIN < safeZ;
    if (xOverlap && zBlock) {
      safeZ = Math.max(safeZ, obs.box.max.z + MARGIN + 0.24);
    }
  }
  return safeZ;
}

/**
 * Builds a tight C1 centripetal spline without cubic undershoot or out-of-order loops.
 */
function buildSmoothSpline(rawPoints: THREE.Vector3[], minFloorY = 0.065): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [rawPoints[0].clone()];
  for (let i = 1; i < rawPoints.length - 1; i++) {
    const prev = pts[pts.length - 1];
    const next = rawPoints[i];
    if (next.distanceToSquared(prev) > 0.004) {
      pts.push(next.clone());
    }
  }
  const endPt = rawPoints[rawPoints.length - 1].clone();
  if (pts[pts.length - 1].distanceToSquared(endPt) <= 0.0001 && pts.length > 1) {
    pts[pts.length - 1].copy(endPt);
  } else {
    pts.push(endPt);
  }

  let curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.28);
  for (let pass = 0; pass < 3; pass++) {
    let worst: THREE.Vector3 | null = null;
    for (let s = 1; s < 36; s++) {
      const pt = curve.getPoint(s / 36);
      if (pt.y < minFloorY && (!worst || pt.y < worst.y)) {
        worst = pt;
      }
    }
    if (!worst) break;
    const segIdx = findNearestSegmentIndex(pts, worst);
    // Elevate neighboring flat segment vertices rather than inserting close duplicate tangents
    const iA = Math.max(1, segIdx);
    const iB = Math.min(pts.length - 2, segIdx + 1);
    let liftedNeighbor = false;
    if (iA >= 1 && iA < pts.length - 1 && pts[iA].y < DESK_REST_Y + 0.1) {
      pts[iA].y = Math.max(pts[iA].y, DESK_REST_Y + 0.03);
      liftedNeighbor = true;
    }
    if (iB >= 1 && iB < pts.length - 1 && pts[iB].y < DESK_REST_Y + 0.1) {
      pts[iB].y = Math.max(pts[iB].y, DESK_REST_Y + 0.03);
      liftedNeighbor = true;
    }
    if (!liftedNeighbor) {
      const midPt = pts[segIdx].clone().lerp(pts[segIdx + 1], 0.5);
      midPt.y = Math.max(DESK_REST_Y, worst.y + 0.09);
      pts.splice(segIdx + 1, 0, midPt);
    }
    curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.28);
  }
  return curve;
}

/**
 * Computes the closest apron entry point just outside the breadboard perimeter toward `fromPos`.
 */
function nearestBoardApronApproach(
  holeStub: THREE.Vector3,
  fromPos: THREE.Vector3,
  boardObs: ChassisObstacle | undefined,
  laneElevation: number,
): THREE.Vector3 {
  if (!boardObs) {
    return new THREE.Vector3(
      fromPos.x * 0.35 + holeStub.x * 0.65,
      Math.max(holeStub.y + 0.14, 0.38 + laneElevation),
      fromPos.z * 0.35 + holeStub.z * 0.65,
    );
  }
  const bxMin = boardObs.box.min.x - 0.18;
  const bxMax = boardObs.box.max.x + 0.18;
  const bzMin = boardObs.box.min.z - 0.18;
  const bzMax = boardObs.box.max.z + 0.18;

  let ex = Math.max(bxMin, Math.min(bxMax, fromPos.x * 0.2 + holeStub.x * 0.8));
  let ez = holeStub.z;
  if (fromPos.z < bzMin || (holeStub.z < 0 && fromPos.z < 0.8)) {
    ez = bzMin - 0.16;
  } else if (holeStub.z > 0.35 && fromPos.z >= bzMax - 0.25) {
    ez = bzMax + 0.16;
  } else if (fromPos.x < bxMin) {
    ex = bxMin - 0.16;
    ez = Math.max(bzMin, Math.min(bzMax, holeStub.z * 0.65 + fromPos.z * 0.35));
  } else if (fromPos.x > bxMax) {
    ex = bxMax + 0.16;
    ez = Math.max(bzMin, Math.min(bzMax, holeStub.z * 0.65 + fromPos.z * 0.35));
  } else {
    ez = bzMax + 0.16;
  }

  return new THREE.Vector3(ex, boardObs.box.max.y + 0.24 + laneElevation, ez);
}

/**
 * Generates an unobstructed macro seed spline before PBD physics relaxation.
 */
function routeBenchWireSeed(
  a: WireTerminalPose,
  b: WireTerminalPose,
  obstacles: ChassisObstacle[],
  laneIndex = 0,
): THREE.CatmullRomCurve3 {
  const p0 = a.position.clone();
  const p1 = b.position.clone();
  const n0 = a.normal.clone().normalize();
  const n1 = b.normal.clone().normalize();
  const laneRank = laneIndex % 5;
  const laneSide = (laneRank - 2) * 0.055;
  const laneDrop = laneRank * 0.022;

  // 1. Breadboard-to-Breadboard solid-core jumper: smooth cosine-arch U-curve (zero cubic corner overshoot)
  if (a.isBreadboard && b.isBreadboard) {
    const dist = p0.distanceTo(p1);
    const archH =
      dist < 0.26
        ? 0.145
        : Math.min(0.62, 0.22 + dist * 0.16 + (laneIndex % 3) * 0.04);

    const deltaXZ = new THREE.Vector3(p1.x - p0.x, 0, p1.z - p0.z);
    const perpXZ =
      deltaXZ.lengthSq() > 1e-4
        ? new THREE.Vector3(-deltaXZ.z, 0, deltaXZ.x).normalize().multiplyScalar((laneRank - 2) * 0.015)
        : new THREE.Vector3();

    const archPts: THREE.Vector3[] = [];
    const steps = dist < 0.26 ? 6 : 8;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const pt = p0.clone().lerp(p1, t);
      const lift = Math.sin(Math.PI * t);
      pt.y += archH * Math.pow(lift, 0.72);
      pt.addScaledVector(perpXZ, lift);
      archPts.push(pt);
    }
    return buildSmoothSpline(archPts, p0.y - 0.01);
  }

  // 2. Instrument <-> Breadboard silicone bench lead
  if (a.isBreadboard !== b.isBreadboard) {
    const instFirst = !a.isBreadboard;
    const instPos = (instFirst ? p0 : p1).clone();
    const instNorm = (instFirst ? n0 : n1).clone();
    const holePos = (instFirst ? p1 : p0).clone();
    const holeNorm = (instFirst ? n1 : n0).clone();

    const instStub = instPos.clone().addScaledVector(instNorm, 0.36);
    const holeStub = holePos.clone().addScaledVector(holeNorm, 0.21);
    const boardObs = obstacles.find((o) => o.id === 'BREADBOARD_830');
    const nonBoardObs = obstacles.filter((o) => o.id !== 'BREADBOARD_830');
    const instObs = nonBoardObs.find(
      (o) =>
        pointHitsAnyObstacle(instPos, [o], 0.45) !== null || pointHitsAnyObstacle(instStub, [o], 0.45) !== null,
    );

    const bxMax = boardObs ? boardObs.box.max.x : 3.23;
    const bzMin = boardObs ? boardObs.box.min.z - 0.2 : -0.32;

    let shoulderPt: THREE.Vector3 | null = null;
    let matSag: THREE.Vector3;

    if (instNorm.y > 0.5 && instObs) {
      // Top-mounted jack (tilted MECO DMM 603+ on right of bench)
      const clearLeftX = Math.min(instObs.box.min.x - MARGIN - 0.14, bxMax + 0.22);
      const rightSideClear = instObs.box.min.x >= bxMax - 0.15;
      if (rightSideClear && holeStub.z <= 1.65) {
        // Gentle elevated bridge cleanly over open air gap onto breadboard upper/mid holes
        shoulderPt = new THREE.Vector3(
          Math.min(instStub.x - 0.25, instObs.box.min.x - 0.12),
          Math.max(instStub.y + 0.06, instObs.box.max.y + 0.16, 0.72 + laneDrop),
          instStub.z * 0.65 + holeStub.z * 0.35,
        );
        matSag = new THREE.Vector3(
          clearLeftX,
          (boardObs?.box.max.y ?? 0.22) + 0.28 + laneDrop,
          instStub.z * 0.35 + holeStub.z * 0.65 + laneSide * 0.2,
        );
      } else {
        // Long reach to front rails or left half -> exit off front-left apron of DMM & sweep front mat
        const exitX = instObs.box.min.x - 0.24;
        const exitZ = Math.max(instStub.z + 0.32, instObs.box.max.z + 0.24);
        shoulderPt = new THREE.Vector3(
          (instStub.x + exitX) * 0.5,
          Math.max(instStub.y, instObs.box.max.y + 0.14),
          (instStub.z + exitZ) * 0.45,
        );
        matSag = clearWaypoint(
          new THREE.Vector3(exitX, DESK_REST_Y + 0.02 + laneDrop, exitZ + Math.abs(laneSide) * 0.4),
          obstacles,
        );
      }
    } else {
      // Front-panel jack (PHY 8240D or FGEN/CRO): smooth monotonic glide from plug barrel to open mat
      const frontLimitZ = instObs ? instObs.box.max.z + MARGIN + 0.22 : instStub.z + 0.26;
      const rawZ =
        instStub.z < bzMin
          ? Math.min(bzMin - 0.18, Math.max(instStub.z + 0.32, frontLimitZ))
          : Math.max(instStub.z + 0.34, frontLimitZ);
      shoulderPt = new THREE.Vector3(
        instStub.x + instNorm.x * 0.14 + laneSide * 0.2,
        (instStub.y + DESK_REST_Y) * 0.52,
        (instStub.z + rawZ) * 0.5,
      );
      matSag = clearWaypoint(
        new THREE.Vector3(
          instStub.x + laneSide * 0.45,
          DESK_REST_Y + 0.02 + laneDrop,
          rawZ + Math.abs(laneSide) * 0.35,
        ),
        obstacles,
      );
    }

    const boardLip = clearWaypoint(
      nearestBoardApronApproach(holeStub, matSag, boardObs, laneDrop * 0.6),
      nonBoardObs,
    );

    // If matSag is already positioned beside/above the target edge-zone hole, go directly via a single gentle arch
    const closeDirectToEdge =
      matSag.y >= (boardObs?.box.max.y ?? 0.22) + 0.2 &&
      Math.hypot(holeStub.x - matSag.x, holeStub.z - matSag.z) < 1.35;

    let midPts: THREE.Vector3[];
    if (closeDirectToEdge) {
      const peakPt = matSag.clone().lerp(holeStub, 0.55);
      peakPt.y = Math.max(matSag.y, holeStub.y + 0.16);
      midPts = [matSag, peakPt];
    } else {
      const spanMatToLip = Math.hypot(boardLip.x - matSag.x, boardLip.z - matSag.z);
      const corridorPts: THREE.Vector3[] = [];
      if (spanMatToLip > 1.75 && boardObs && boardLip.z >= boardObs.box.max.z) {
        corridorPts.push(
          clearWaypoint(
            new THREE.Vector3(
              matSag.x * 0.45 + boardLip.x * 0.55,
              DESK_REST_Y + 0.04 + laneDrop,
              Math.max(matSag.z, boardObs.box.max.z + 0.26 + laneDrop * 2),
            ),
            obstacles,
          ),
        );
      }
      const boardArc = holeStub.clone().lerp(boardLip, 0.35);
      boardArc.y = Math.max(holeStub.y + 0.15, boardLip.y + 0.03);
      midPts = [matSag, ...corridorPts, boardLip, boardArc];
    }

    const ordered = instFirst
      ? [instPos, instStub, shoulderPt, ...midPts, holeStub, holePos]
      : [holePos, holeStub, ...midPts.reverse(), shoulderPt, instStub, instPos];

    return buildSmoothSpline(ordered);
  }

  // 3. External Instrument <-> External Instrument test lead
  const s0 = p0.clone().addScaledVector(n0, n0.y > 0.65 ? 0.26 : 0.36);
  const s1 = p1.clone().addScaledVector(n1, n1.y > 0.65 ? 0.26 : 0.36);
  const horizSpan = Math.hypot(s1.x - s0.x, s1.z - s0.z);

  // Adjacent elevated sockets (decade boxes or closely adjacent load bank sockets)
  if (horizSpan < 2.25 && Math.abs(s0.y - s1.y) < 0.35 && s0.y > 0.32 && s1.y > 0.32) {
    const sagMid = s0.clone().lerp(s1, 0.5);
    sagMid.y = Math.max(DESK_REST_Y + 0.08, Math.min(s0.y, s1.y) - Math.min(0.24, horizSpan * 0.12));
    sagMid.z = Math.max(s0.z, s1.z) + 0.16 + laneSide * 0.35;
    const directCurve = buildSmoothSpline([p0, s0, clearWaypoint(sagMid, obstacles), s1, p1]);
    if (findCurveCollisions(directCurve, obstacles, 32).length === 0) {
      return directCurve;
    }
  }

  // Full desktop apron sweep avoiding opaque cabinets AND desk-height boards along the corridor
  const dropY = DESK_REST_Y + 0.02 + laneDrop;
  const startCorridorZ = corridorZForSpan(s0.x - 0.15, s0.x + 0.15, s0.z + 0.32, obstacles, true);
  const endCorridorZ = corridorZForSpan(s1.x - 0.15, s1.x + 0.15, s1.z + 0.32, obstacles, true);

  const boardObs = obstacles.find((o) => o.id === 'BREADBOARD_830');
  const useRearGutter = boardObs && s0.z < boardObs.box.min.z && s1.z < boardObs.box.min.z;

  const spanCorridorZ = useRearGutter
    ? Math.min(boardObs!.box.min.z - 0.2, Math.max(startCorridorZ, endCorridorZ)) + laneSide * 0.5
    : corridorZForSpan(s0.x, s1.x, Math.max(startCorridorZ, endCorridorZ), obstacles, true) + laneSide;

  const drop0Z = useRearGutter ? Math.min(startCorridorZ, spanCorridorZ) : Math.max(startCorridorZ, s0.z + 0.32);
  const drop1Z = useRearGutter ? Math.min(endCorridorZ, spanCorridorZ) : Math.max(endCorridorZ, s1.z + 0.32);

  const drop0 = clearWaypoint(new THREE.Vector3(s0.x + n0.x * 0.1, dropY, drop0Z + Math.abs(laneSide) * 0.3), obstacles);
  const drop1 = clearWaypoint(new THREE.Vector3(s1.x + n1.x * 0.1, dropY, drop1Z + Math.abs(laneSide) * 0.3), obstacles);

  // Mid-shoulders smoothly transition vertical/top jacks (e.g. decade box or optical rail behind tray) toward apron
  const computeShoulder = (s: THREE.Vector3, n: THREE.Vector3, d: THREE.Vector3) => {
    const outZ = n.y > 0.65 ? Math.max(d.z, s.z + 0.26) : (s.z + d.z) * 0.52;
    const midPt = new THREE.Vector3((s.x + d.x) * 0.5, (s.y + d.y) * 0.55, outZ);
    return clearWaypoint(midPt, obstacles);
  };
  const shoulder0 = computeShoulder(s0, n0, drop0);
  const shoulder1 = computeShoulder(s1, n1, drop1);

  const spanZ = useRearGutter
    ? Math.min(boardObs!.box.min.z - 0.22, drop0.z * 0.5 + drop1.z * 0.5 + laneSide * 0.35)
    : Math.max(spanCorridorZ, drop0.z, drop1.z);
  const mid = clearWaypoint(new THREE.Vector3((drop0.x + drop1.x) * 0.5, dropY + 0.03, spanZ), obstacles);
  const lead0 = clearWaypoint(new THREE.Vector3(drop0.x * 0.8 + mid.x * 0.2, dropY + 0.015, drop0.z * 0.6 + mid.z * 0.4), obstacles);
  const lead1 = clearWaypoint(new THREE.Vector3(drop1.x * 0.8 + mid.x * 0.2, dropY + 0.015, drop1.z * 0.6 + mid.z * 0.4), obstacles);

  let curve = buildSmoothSpline([p0, s0, shoulder0, drop0, lead0, mid, lead1, drop1, shoulder1, s1, p1]);

  for (let pass = 0; pass < 3; pass++) {
    const hits = findCurveCollisions(curve, obstacles, 36);
    if (hits.length === 0) break;
    const hit = hits[Math.floor(hits.length / 2)];
    const obs = obstacles.find((o) => o.id === hit.obstacleId);
    if (!obs) break;
    if (obs.allowTopPass && !useRearGutter) {
      // Lift shoulder above low tray if entering/exiting behind tray (e.g. OPTICAL_LENS_TRAY)
      if (hit.t > 0.65) {
        shoulder1.y = Math.max(shoulder1.y, obs.box.max.y + MARGIN + 0.14);
        drop1.z = Math.max(drop1.z, obs.box.max.z + MARGIN + 0.28);
      } else if (hit.t < 0.35) {
        shoulder0.y = Math.max(shoulder0.y, obs.box.max.y + MARGIN + 0.14);
        drop0.z = Math.max(drop0.z, obs.box.max.z + MARGIN + 0.28);
      } else {
        const pushZ = obs.box.max.z + MARGIN + 0.26 + pass * 0.08;
        mid.z = Math.max(mid.z, pushZ);
        lead0.z = Math.max(lead0.z, pushZ * 0.85);
        lead1.z = Math.max(lead1.z, pushZ * 0.85);
      }
    } else if (useRearGutter && obs.allowTopPass) {
      const pullZ = obs.box.min.z - MARGIN - 0.16;
      mid.z = Math.min(mid.z, pullZ);
      lead0.z = Math.min(lead0.z, pullZ);
      lead1.z = Math.min(lead1.z, pullZ);
    } else {
      const pushZ = obs.box.max.z + MARGIN + 0.26 + pass * 0.08;
      mid.z = Math.max(mid.z, pushZ);
      lead0.z = Math.max(lead0.z, pushZ);
      lead1.z = Math.max(lead1.z, pushZ);
    }
    curve = buildSmoothSpline([p0, s0, shoulder0, drop0, lead0, mid, lead1, drop1, shoulder1, s1, p1]);
  }

  return curve;
}

/**
 * Collision-based PBD rope physics router solving all bench wires simultaneously:
 * gravity drape, flexural rod stiffness, socket strain-relief necks, OBB chassis/component
 * clearance, and true 3D wire-to-wire capsule separation so no cables overlap in flight.
 */
export function routeAllBenchWires(
  inputs: BenchWireInput[],
  obstacles: ChassisObstacle[],
): THREE.CatmullRomCurve3[] {
  if (inputs.length === 0) return [];

  const solidObstacles = obstacles.filter((o) => !o.isComponent);
  const chassisOnly = solidObstacles.filter((o) => !o.allowTopPass);
  const chassisWorldMats = chassisOnly.map((o) => (o.invMatrix ? o.invMatrix.clone().invert() : null));
  const compObstacles = obstacles.filter((o) => o.isComponent);
  const boardObs = solidObstacles.find((o) => o.id === 'BREADBOARD_830');

  interface WireSim {
    id: string;
    isJumper: boolean;
    r: number;
    p0: THREE.Vector3;
    p1: THREE.Vector3;
    neck0: THREE.Vector3;
    neck1: THREE.Vector3;
    nodes: THREE.Vector3[];
    restKappa: THREE.Vector3[];
    segRest: number;
    nearStartComp: Set<number>;
    nearEndComp: Set<number>;
  }

  const sims: WireSim[] = inputs.map((inp, idx) => {
    const isJumper = Boolean(inp.a.isBreadboard && inp.b.isBreadboard);
    const r = inp.radius ?? (isJumper ? 0.0145 : 0.021);
    const seed = routeBenchWireSeed(inp.a, inp.b, solidObstacles, idx);
    const nNodes = isJumper ? 18 : 26;
    const nodes = seed.getSpacedPoints(nNodes - 1);
    nodes[0].copy(inp.a.position);
    nodes[nNodes - 1].copy(inp.b.position);

    // Precompute discrete Kirchhoff rest curvature vectors so stiff wires preserve arches without buckling
    const restKappa = nodes.map((pt, i) => {
      if (i === 0 || i === nNodes - 1) return new THREE.Vector3();
      return pt.clone().sub(nodes[i - 1].clone().add(nodes[i + 1]).multiplyScalar(0.5));
    });

    let arcLen = 0;
    for (let i = 0; i < nNodes - 1; i++) {
      arcLen += nodes[i].distanceTo(nodes[i + 1]);
    }
    const segRest = arcLen / (nNodes - 1);
    const n0 = inp.a.normal.clone().normalize();
    const n1 = inp.b.normal.clone().normalize();
    const boot0 = Math.min(isJumper ? 0.1 : 0.22, segRest * 1.05);
    const boot1 = Math.min(isJumper ? 0.1 : 0.22, segRest * 1.05);

    // Track component bodies directly flanking the wire endpoints so adjacent pin entry stays exact
    const nearStartComp = new Set<number>();
    const nearEndComp = new Set<number>();
    compObstacles.forEach((cObs, ci) => {
      if (pointHitsAnyObstacle(inp.a.position, [cObs], 0.115)) nearStartComp.add(ci);
      if (pointHitsAnyObstacle(inp.b.position, [cObs], 0.115)) nearEndComp.add(ci);
    });

    return {
      id: inp.id,
      isJumper,
      r,
      p0: inp.a.position.clone(),
      p1: inp.b.position.clone(),
      neck0: inp.a.position.clone().addScaledVector(n0, boot0),
      neck1: inp.b.position.clone().addScaledVector(n1, boot1),
      nodes,
      restKappa,
      segRest,
      nearStartComp,
      nearEndComp,
    };
  });

  const cA = new THREE.Vector3();
  const cB = new THREE.Vector3();
  const push = new THREE.Vector3();
  const avg = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const localPt = new THREE.Vector3();

  const ITERS = 44;
  for (let iter = 0; iter < ITERS; iter++) {
    const settleOnly = iter >= ITERS - 6;

    // 1. Socket pins, axial exit alignment, gravity sag, and flexural bending stiffness
    for (const s of sims) {
      const N = s.nodes.length;
      s.nodes[0].copy(s.p0);
      s.nodes[N - 1].copy(s.p1);
      if (!settleOnly) {
        s.nodes[1].lerp(s.neck0, 0.55);
        s.nodes[N - 2].lerp(s.neck1, 0.55);
      }

      const grav = settleOnly ? 0 : s.isJumper ? 0 : 0.0014;
      const bendK = settleOnly ? 0.18 : s.isJumper ? 0.28 : 0.24;
      for (let i = 1; i < N - 1; i++) {
        if (grav > 0) {
          const w = Math.sin((i / (N - 1)) * Math.PI);
          s.nodes[i].y -= grav * w;
        }
        avg.copy(s.nodes[i - 1]).add(s.nodes[i + 1]).multiplyScalar(0.5).add(s.restKappa[i]);
        s.nodes[i].lerp(avg, bendK);
      }

      // 2. Gauss-Seidel inextensible segment length preservation (2 forward/back sweeps)
      for (let sweep = 0; sweep < 2; sweep++) {
        for (let i = 0; i < N - 1; i++) {
          const aPt = s.nodes[i];
          const bPt = s.nodes[i + 1];
          delta.subVectors(bPt, aPt);
          const dist = delta.length();
          if (dist < 1e-6) continue;
          const target = Math.max(s.segRest * (s.isJumper ? 0.98 : 0.92), Math.min(s.segRest * 1.005, dist));
          const diff = (dist - target) / dist;
          if (Math.abs(diff) < 1e-5) continue;
          const wA = i === 0 ? 0 : i === 1 ? 0.45 : 1;
          const wB = i + 1 === N - 1 ? 0 : i + 1 === N - 2 ? 0.45 : 1;
          const wSum = wA + wB;
          if (wSum <= 0) continue;
          aPt.addScaledVector(delta, diff * (wA / wSum));
          bPt.addScaledVector(delta, -diff * (wB / wSum));
        }
      }
    }

    // 3. Multi-wire pairwise capsule collision resolution (separates crossing cables physically)
    for (let u = 0; u < sims.length; u++) {
      const A = sims[u];
      const Nu = A.nodes.length;
      for (let v = u + 1; v < sims.length; v++) {
        const B = sims[v];
        const Nv = B.nodes.length;
        const minSep = A.r + B.r + (A.isJumper && B.isJumper ? 0.018 : 0.032);
        const minSepSq = minSep * minSep;

        const shareSS = A.p0.distanceToSquared(B.p0) < 0.004 || A.p0.distanceToSquared(B.p1) < 0.004;
        const shareEE = A.p1.distanceToSquared(B.p0) < 0.004 || A.p1.distanceToSquared(B.p1) < 0.004;

        for (let i = 1; i < Nu - 2; i++) {
          if (shareSS && i < 3) continue;
          if (shareEE && i > Nu - 4) continue;
          for (let j = 1; j < Nv - 2; j++) {
            const { dSq, s, t } = closestPointsBetweenSegments(
              A.nodes[i],
              A.nodes[i + 1],
              B.nodes[j],
              B.nodes[j + 1],
              cA,
              cB,
            );
            if (dSq >= minSepSq) continue;
            if (
              (cA.distanceToSquared(B.p0) < 0.022 && A.p0.distanceToSquared(B.p0) < 0.005) ||
              (cA.distanceToSquared(B.p1) < 0.022 && A.p1.distanceToSquared(B.p1) < 0.005)
            ) {
              continue;
            }

            const d = Math.sqrt(dSq);
            const overlap = minSep - d;
            if (d < 1e-5) {
              push.set(0.18, 1, 0.18).normalize();
            } else {
              push.subVectors(cA, cB).divideScalar(d);
            }

            // On benchtop planes, bias crossing leads slightly vertically so upper wire drapes over lower wire
            const nearBench = cA.y < 0.28 && cB.y < 0.28;
            if (nearBench && Math.abs(push.y) < 0.45) {
              push.y = 0.55;
              push.normalize();
            }

            const wA0 = i === 1 ? 0.35 : 1 - s;
            const wA1 = i + 1 === Nu - 2 ? 0.35 : s;
            const wB0 = j === 1 ? 0.35 : 1 - t;
            const wB1 = j + 1 === Nv - 2 ? 0.35 : t;
            const amp = overlap * 0.56;

            // Asymmetric split lifts wire A if A & B share the tabletop so lower wire doesn't sink below desk
            const liftA = push.y >= 0 ? 0.65 : 0.35;
            const liftB = 1 - liftA;
            A.nodes[i].addScaledVector(push, amp * liftA * wA0);
            A.nodes[i + 1].addScaledVector(push, amp * liftA * wA1);
            if (i - 1 >= 2) A.nodes[i - 1].addScaledVector(push, amp * liftA * wA0 * 0.45);
            if (i + 2 <= Nu - 3) A.nodes[i + 2].addScaledVector(push, amp * liftA * wA1 * 0.45);
            B.nodes[j].addScaledVector(push, -amp * liftB * wB0);
            B.nodes[j + 1].addScaledVector(push, -amp * liftB * wB1);
            if (j - 1 >= 2) B.nodes[j - 1].addScaledVector(push, -amp * liftB * wB0 * 0.45);
            if (j + 2 <= Nv - 3) B.nodes[j + 2].addScaledVector(push, -amp * liftB * wB1 * 0.45);
          }
        }
      }
    }

    // 4. Desk surface, breadboard deck, OBB chassis obstacles, and placed component domes + smooth distribution
    for (const s of sims) {
      const N = s.nodes.length;
      s.nodes[0].copy(s.p0);
      s.nodes[N - 1].copy(s.p1);

      if (s.isJumper) {
        for (let i = 2; i < N - 2; i++) {
          avg.copy(s.nodes[i - 1]).add(s.nodes[i + 1]).multiplyScalar(0.5).add(s.restKappa[i]);
          s.nodes[i].lerp(avg, 0.25);
        }
      }

      for (let i = 1; i < N - 1; i++) {
        const pt = s.nodes[i];
        let floorY = DESK_REST_Y - 0.01 + s.r;
        if (
          boardObs &&
          pt.x >= boardObs.box.min.x - 0.03 &&
          pt.x <= boardObs.box.max.x + 0.03 &&
          pt.z >= boardObs.box.min.z - 0.03 &&
          pt.z <= boardObs.box.max.z + 0.03
        ) {
          floorY = Math.max(floorY, boardObs.box.max.y + s.r + (i === 1 || i === N - 2 ? 0.0 : 0.02));
        }
        if (pt.y < floorY) pt.y = floorY;

        if (i >= 2 && i <= N - 3) {
          for (let oi = 0; oi < chassisOnly.length; oi++) {
            const obs = chassisOnly[oi];
            if (!pointHitsAnyObstacle(pt, [obs], s.r + 0.045)) continue;
            if (obs.localBox && obs.invMatrix && chassisWorldMats[oi]) {
              localPt.copy(pt).applyMatrix4(obs.invMatrix);
              const pad = s.r + 0.065;
              const dTop = obs.localBox.max.y + pad - localPt.y;
              const dFront = obs.localBox.max.z + pad - localPt.z;
              const dLeft = localPt.x - (obs.localBox.min.x - pad);
              const dRight = obs.localBox.max.x + pad - localPt.x;
              if (dFront <= Math.min(dTop, dLeft, dRight)) {
                localPt.z = obs.localBox.max.z + pad;
              } else if (dTop <= Math.min(dLeft, dRight)) {
                localPt.y = obs.localBox.max.y + pad;
              } else if (dLeft < dRight) {
                localPt.x = obs.localBox.min.x - pad;
              } else {
                localPt.x = obs.localBox.max.x + pad;
              }
              pt.copy(localPt).applyMatrix4(chassisWorldMats[oi]!);
            } else {
              const pushed = clearWaypoint(pt, [obs]);
              pt.copy(pushed);
            }
          }

          compObstacles.forEach((cObs, ci) => {
            if ((i <= 2 && s.nearStartComp.has(ci)) || (i >= N - 3 && s.nearEndComp.has(ci))) return;
            const pad = s.r + 0.03;
            if (
              pt.x >= cObs.box.min.x - pad &&
              pt.x <= cObs.box.max.x + pad &&
              pt.z >= cObs.box.min.z - pad &&
              pt.z <= cObs.box.max.z + pad &&
              pt.y < cObs.box.max.y + pad
            ) {
              pt.y = cObs.box.max.y + pad;
            }
          });
        }
      }
    }
  }

  return sims.map((s) => new THREE.CatmullRomCurve3(s.nodes, false, 'centripetal', 0.25));
}

export function routeBenchWire(
  a: WireTerminalPose,
  b: WireTerminalPose,
  obstacles: ChassisObstacle[],
  laneIndex = 0,
): THREE.CatmullRomCurve3 {
  if (obstacles.some((o) => o.isComponent)) {
    return routeAllBenchWires([{ id: 'w', a, b }], obstacles)[0];
  }
  const seed = routeBenchWireSeed(a, b, obstacles, laneIndex);
  const pts = seed.getSpacedPoints(Boolean(a.isBreadboard && b.isBreadboard) ? 17 : 25);
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.25);
}
