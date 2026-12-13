import * as THREE from 'three';

export interface WireTerminalPose {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  isBreadboard?: boolean;
}

export interface ChassisObstacle {
  id: string;
  box: THREE.Box3;
  /** Keep-out zone where cables may skirt in front (+Z) rather than arcing blindly through. */
  allowTopPass?: boolean;
}

const DESK_WIRE_Y = 0.18;
const MARGIN = 0.14;

/**
 * Resolves whether a 3D point lies inside an obstacle box padded by safety margin.
 */
export function pointHitsAnyObstacle(
  pt: THREE.Vector3,
  obstacles: ChassisObstacle[],
  margin = MARGIN,
): ChassisObstacle | null {
  for (const obs of obstacles) {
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
 * Checks whether any sampled point along the interior segment [t=0.08..0.92] of a curve
 * penetrates an equipment chassis Box3. Used both for runtime routing checks and automated tests.
 */
export function findCurveCollisions(
  curve: THREE.Curve<THREE.Vector3>,
  obstacles: ChassisObstacle[],
  samples = 40,
): Array<{ t: number; obstacleId: string; point: THREE.Vector3 }> {
  const hits: Array<{ t: number; obstacleId: string; point: THREE.Vector3 }> = [];
  for (let i = 3; i <= samples - 3; i++) {
    const t = i / samples;
    const pt = curve.getPoint(t);
    const hit = pointHitsAnyObstacle(pt, obstacles, 0.04);
    if (hit) {
      hits.push({ t, obstacleId: hit.id, point: pt });
    }
  }
  return hits;
}

/**
 * Nudge a point clear of blocking equipment hulls using the front bench apron (+Z) or safe overhead lift.
 */
function nudgeClear(
  pt: THREE.Vector3,
  obstacles: ChassisObstacle[],
): THREE.Vector3 {
  const out = pt.clone();
  for (let pass = 0; pass < 4; pass++) {
    const hit = pointHitsAnyObstacle(out, obstacles, MARGIN);
    if (!hit) break;
    if (hit.allowTopPass && out.y >= hit.box.max.y - 0.35) {
      out.y = hit.box.max.y + MARGIN + 0.08;
    } else {
      // Skirt cleanly out in front (+Z) along the ESD bench mat rather than slicing behind/through!
      out.z = Math.max(out.z, hit.box.max.z + MARGIN + 0.14);
      out.y = Math.max(DESK_WIRE_Y, Math.min(out.y, 0.32));
    }
  }
  return out;
}

/**
 * Builds an obstacle-aware 3D Catmull-Rom jumper curve leaving each socket perpendicular
 * to its connector normal and draping across open ESD bench corridors without slicing
 * through power supply cabinets, optical beams, or instrument bodies.
 */
export function routeBenchWire(
  a: WireTerminalPose,
  b: WireTerminalPose,
  obstacles: ChassisObstacle[],
  laneIndex = 0,
): THREE.CatmullRomCurve3 {
  const p0 = a.position.clone();
  const p1 = b.position.clone();
  const laneOffset = ((laneIndex % 5) - 2) * 0.055;

  // Compact breadboard-to-breadboard jumper: neat vertical loop cleanly above DIP parts
  if (a.isBreadboard && b.isBreadboard) {
    const dist = p0.distanceTo(p1);
    const arcY = Math.max(p0.y, p1.y) + Math.min(0.62, 0.22 + dist * 0.14 + (laneIndex % 3) * 0.04);
    const s0 = p0.clone().addScaledVector(a.normal, 0.14);
    const s1 = p1.clone().addScaledVector(b.normal, 0.14);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    mid.y = arcY;
    return new THREE.CatmullRomCurve3([p0, s0, mid, s1, p1], false, 'centripetal', 0.35);
  }

  // Exit straight out along connector axis
  const stemLenA = a.isBreadboard ? 0.26 : 0.34;
  const stemLenB = b.isBreadboard ? 0.26 : 0.34;
  const s0 = p0.clone().addScaledVector(a.normal.clone().normalize(), stemLenA);
  const s1 = p1.clone().addScaledVector(b.normal.clone().normalize(), stemLenB);

  // Instrument <-> Breadboard test lead: single silky arched curve straight from front/top terminal to breadboard hole
  if (a.isBreadboard !== b.isBreadboard) {
    const instPos = a.isBreadboard ? s1 : s0;
    const holePos = a.isBreadboard ? s0 : s1;
    const span = instPos.distanceTo(holePos);
    const apexY = Math.max(instPos.y, holePos.y) + Math.min(0.95, 0.3 + span * 0.09) + (laneIndex % 3) * 0.04;
    const mid = instPos.clone().add(holePos).multiplyScalar(0.5);
    mid.y = apexY;
    // Keep midpoint slightly forward of back-row cabinets so wire flows gracefully
    mid.z = Math.max(mid.z, instPos.z * 0.45 + holePos.z * 0.55);

    const directPts = [p0, s0, nudgeClear(mid, obstacles), s1, p1];
    const directCurve = new THREE.CatmullRomCurve3(directPts, false, 'centripetal', 0.4);
    const hits = findCurveCollisions(directCurve, obstacles, 28).filter(
      (h) => h.obstacleId !== 'BREADBOARD_830' || h.point.y < 0.22,
    );
    if (hits.length === 0) {
      return directCurve;
    }
  }

  // Drop or arch cleanly onto a shared front tabletop corridor when spanning two bench instruments
  const frontCorridorZ = Math.max(
    s0.z + 0.22,
    s1.z + 0.22,
    obstacles.reduce((maxZ, o) => Math.max(maxZ, o.box.max.z), -Infinity) * 0.5,
  );

  // Keep desk corridor clear of any obstacle between x0 and x1
  const minX = Math.min(s0.x, s1.x) - 0.15;
  const maxX = Math.max(s0.x, s1.x) + 0.15;
  let safeCorridorZ = Math.max(s0.z, s1.z);
  for (const obs of obstacles) {
    const xOverlaps = obs.box.max.x >= minX && obs.box.min.x <= maxX;
    if (xOverlaps && !obs.allowTopPass) {
      safeCorridorZ = Math.max(safeCorridorZ, obs.box.max.z + MARGIN + 0.28);
    }
  }
  safeCorridorZ = Math.max(safeCorridorZ, Math.min(frontCorridorZ, 2.35)) + laneOffset;

  const w0 = s0.clone();
  const points: THREE.Vector3[] = [p0, s0];

  if (!a.isBreadboard) {
    const hitA = pointHitsAnyObstacle(new THREE.Vector3(s0.x, DESK_WIRE_Y, s0.z + 0.2), obstacles, MARGIN);
    if ((a.normal.y > 0.4 || s0.y > 0.5) && hitA) {
      points.push(new THREE.Vector3(s0.x, Math.max(s0.y, hitA.box.max.y + 0.18), hitA.box.max.z + MARGIN + 0.26));
    }
    w0.y = DESK_WIRE_Y + (laneIndex % 3) * 0.03;
    w0.z = Math.max(s0.z + 0.25, safeCorridorZ * 0.65 + s0.z * 0.35);
    if (hitA) w0.z = Math.max(w0.z, hitA.box.max.z + MARGIN + 0.26);
  } else {
    w0.y = Math.max(s0.y + 0.16, 0.42);
  }

  const w1 = s1.clone();
  const tailPoints: THREE.Vector3[] = [];
  if (!b.isBreadboard) {
    const hitB = pointHitsAnyObstacle(new THREE.Vector3(s1.x, DESK_WIRE_Y, s1.z + 0.2), obstacles, MARGIN);
    w1.y = DESK_WIRE_Y + (laneIndex % 3) * 0.03;
    w1.z = Math.max(s1.z + 0.25, safeCorridorZ * 0.65 + s1.z * 0.35);
    if (hitB) w1.z = Math.max(w1.z, hitB.box.max.z + MARGIN + 0.26);
    if ((b.normal.y > 0.4 || s1.y > 0.5) && hitB) {
      tailPoints.push(
        new THREE.Vector3(s1.x, Math.max(s1.y, hitB.box.max.y + 0.18), hitB.box.max.z + MARGIN + 0.26),
      );
    }
  } else {
    w1.y = Math.max(s1.y + 0.16, 0.42);
  }

  const mid = w0.clone().add(w1).multiplyScalar(0.5);
  mid.z = Math.max(mid.z, safeCorridorZ);
  if (!a.isBreadboard || !b.isBreadboard) {
    // Slightly bow mid.y gently upward above DESK_WIRE_Y so spline centripetal tension never sinks into the mat
    mid.y = Math.max(DESK_WIRE_Y + 0.05 + (laneIndex % 3) * 0.03, Math.min(w0.y, w1.y) + 0.04);
  }

  points.push(nudgeClear(w0, obstacles), nudgeClear(mid, obstacles), nudgeClear(w1, obstacles), ...tailPoints, s1, p1);

  // Filter out near-duplicate points before building CatmullRomCurve3 so tangents stay smooth
  const deduped: THREE.Vector3[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    if (points[i].distanceToSquared(deduped[deduped.length - 1]) > 0.0025) {
      deduped.push(points[i]);
    }
  }
  if (deduped.length === 1) deduped.push(p1.clone());

  let curve = new THREE.CatmullRomCurve3(deduped, false, 'centripetal', 0.35);

  // Iterative safety refinement: push/lift any grazing interior span outside all chassis hulls and above desk mat
  for (let pass = 0; pass < 4; pass++) {
    let minPt: { t: number; y: number; point: THREE.Vector3 } | null = null;
    for (let s = 1; s < 32; s++) {
      const t = s / 32;
      const pt = curve.getPoint(t);
      if (!minPt || pt.y < minPt.y) minPt = { t, y: pt.y, point: pt };
    }
    if (minPt && minPt.y < 0.06) {
      const liftPt = minPt.point.clone();
      liftPt.y = DESK_WIRE_Y;
      const idx = Math.max(1, Math.min(deduped.length - 1, Math.round(minPt.t * (deduped.length - 1))));
      deduped.splice(idx, 0, nudgeClear(liftPt, obstacles));
      curve = new THREE.CatmullRomCurve3(deduped, false, 'centripetal', 0.35);
      continue;
    }

    const collisions = findCurveCollisions(curve, obstacles, 32);
    if (collisions.length === 0) break;
    const midHit = collisions[Math.floor(collisions.length / 2)];
    const hitBox = obstacles.find((o) => o.id === midHit.obstacleId);
    const fixedPt = midHit.point.clone();
    if (hitBox) {
      if (midHit.point.y >= hitBox.box.max.y - 0.22) {
        fixedPt.y = hitBox.box.max.y + MARGIN + 0.14;
      } else {
        fixedPt.z = hitBox.box.max.z + MARGIN + 0.24;
      }
    }
    const insertIdx = Math.max(1, Math.min(deduped.length - 1, Math.round(midHit.t * (deduped.length - 1))));
    deduped.splice(insertIdx, 0, nudgeClear(fixedPt, obstacles));
    curve = new THREE.CatmullRomCurve3(deduped, false, 'centripetal', 0.35);
  }

  return curve;
}
