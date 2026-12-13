import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  findCurveCollisions,
  routeBenchWire,
  type ChassisObstacle,
  type WireTerminalPose,
} from '../src/scene/wireRouter.js';

function makeAp07Rig() {
  const psuPos = new THREE.Vector3(-3.75, 0, -0.35);
  const psuQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.22, 0));
  const dmmPos = new THREE.Vector3(4.55, 0.02, 0.25);
  const dmmQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.28, 0));

  const psuOut = (lx: number, ly: number, lz: number): WireTerminalPose => ({
    position: new THREE.Vector3(lx, ly, lz).applyQuaternion(psuQuat).add(psuPos),
    normal: new THREE.Vector3(0, -0.05, 1).applyQuaternion(psuQuat).normalize(),
    isBreadboard: false,
  });

  const dmmJack = (lx: number, ly: number, lz: number): WireTerminalPose => ({
    position: new THREE.Vector3(lx, ly, lz).applyQuaternion(dmmQuat).add(dmmPos),
    normal: new THREE.Vector3(0, 0.92, 0.35).applyQuaternion(dmmQuat).normalize(),
    isBreadboard: false,
  });

  const pdPost = (xOff: number): WireTerminalPose => ({
    position: new THREE.Vector3(0.45 + 0.72 + xOff, 0.86, -0.65 + 0.42),
    normal: new THREE.Vector3(0, -0.08, 1).normalize(),
    isBreadboard: false,
  });

  const psuBox = new THREE.Box3(
    new THREE.Vector3(-2.0, 0.05, -1.35),
    new THREE.Vector3(2.0, 2.4, 1.35),
  ).applyMatrix4(new THREE.Matrix4().compose(psuPos, psuQuat, new THREE.Vector3(1, 1, 1)));

  const dmmBox = new THREE.Box3(
    new THREE.Vector3(-0.96, 0, -1.43),
    new THREE.Vector3(0.96, 0.46, 1.43),
  ).applyMatrix4(new THREE.Matrix4().compose(dmmPos, dmmQuat, new THREE.Vector3(1, 1, 1)));

  const obstacles: ChassisObstacle[] = [
    { id: 'PHY8240D', box: psuBox, allowTopPass: false },
    { id: 'DMM', box: dmmBox, allowTopPass: false },
    {
      id: 'OPTICAL_RAIL_AND_BEAM',
      box: new THREE.Box3(new THREE.Vector3(-2.35, 0, -1.1), new THREE.Vector3(3.25, 1.45, -0.27)),
      allowTopPass: false,
    },
    {
      id: 'OPTICAL_LENS_TRAY',
      box: new THREE.Box3(new THREE.Vector3(-2.3, 0, -0.13), new THREE.Vector3(1.6, 0.62, 0.53)),
      allowTopPass: true,
    },
  ];

  return {
    obstacles,
    poses: {
      ch1Pos: psuOut(-0.65, 0.65, 1.54),
      ch1Neg: psuOut(-1.05, 0.65, 1.54),
      dmmVoma: dmmJack(0.0, 0.54, 1.02),
      dmmCom: dmmJack(0.48, 0.54, 1.02),
      pdAnode: pdPost(-0.14),
      pdCathode: pdPost(0.14),
    },
  };
}

describe('routeBenchWire 3D obstacle avoidance', () => {
  it('routes all AP-07 optical bench patch cables with ZERO chassis/beam intersections', () => {
    const { obstacles, poses } = makeAp07Rig();

    const cables: Array<[WireTerminalPose, WireTerminalPose]> = [
      [poses.ch1Pos, poses.dmmVoma],
      [poses.dmmCom, poses.pdCathode],
      [poses.pdAnode, poses.ch1Neg],
    ];

    cables.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, obstacles, i);
      const hits = findCurveCollisions(curve, obstacles);
      expect(hits, `Wire ${i} hit obstacle: ${JSON.stringify(hits[0])}`).toEqual([]);
      for (let s = 0; s <= 32; s++) {
        const pt = curve.getPoint(s / 32);
        expect(pt.y, `Wire ${i} sank into ESD desk floor at y=${pt.y}`).toBeGreaterThanOrEqual(0.04);
      }
    });
  });

  it('KNOWN-BAD-RED: naive vertical-lifted Bezier slices straight through PHY8240D and triggers collision detection', () => {
    const { obstacles, poses } = makeAp07Rig();
    const p0 = poses.ch1Neg.position;
    // Simulate legacy rear-facing post behind optical rail + naive +Y lift
    const badRearPost = new THREE.Vector3(1.1, 0.76, -1.05);
    const naiveCurve = new THREE.CubicBezierCurve3(
      p0,
      new THREE.Vector3(p0.x, p0.y + 1.2, p0.z),
      new THREE.Vector3(badRearPost.x, badRearPost.y + 1.2, badRearPost.z),
      badRearPost,
    );
    const hits = findCurveCollisions(naiveCurve, obstacles);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.obstacleId === 'PHY8240D' || h.obstacleId === 'OPTICAL_RAIL_AND_BEAM')).toBe(
      true,
    );
  });
});
