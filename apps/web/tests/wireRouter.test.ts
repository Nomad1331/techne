import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  findCurveCollisions,
  routeBenchWire,
  type ChassisObstacle,
  type WireTerminalPose,
} from '../src/scene/wireRouter.js';

function makeAp07Rig() {
  const psuPos = new THREE.Vector3(-4.65, 0, -0.55);
  const psuQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.22, 0));
  const dmmPos = new THREE.Vector3(5.15, 0.02, 0.35);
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
    position: new THREE.Vector3(0.8 + 0.72 + xOff, 0.86, -0.35 + 0.42),
    normal: new THREE.Vector3(0, -0.08, 1).normalize(),
    isBreadboard: false,
  });

  const psuBox = new THREE.Box3(
    new THREE.Vector3(-1.95, 0.08, -1.3),
    new THREE.Vector3(1.95, 2.4, 1.3),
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
      box: new THREE.Box3(new THREE.Vector3(-1.65, 0, -0.8), new THREE.Vector3(3.25, 1.45, 0.03)),
      allowTopPass: false,
    },
    {
      id: 'OPTICAL_LENS_TRAY',
      box: new THREE.Box3(new THREE.Vector3(-0.95, 0, 0.17), new THREE.Vector3(2.65, 0.62, 0.83)),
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
    expect(obstacles[0].box.intersectsBox(obstacles[2].box)).toBe(false);
    expect(obstacles[1].box.intersectsBox(obstacles[2].box)).toBe(false);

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

  it('routes all BEEE-10 CE amplifier PSU, DMM, FGEN, and CRO wires cleanly around FGEN_CRO and chassis boxes', () => {
    const psuPos = new THREE.Vector3(-5.2, 0, -0.95);
    const psuQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.24, 0));
    const dmmPos = new THREE.Vector3(4.65, 0.02, 0.55);
    const dmmQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.28, 0));
    const rackPos = new THREE.Vector3(-0.1, 0, -2.35);

    const psuOut = (lx: number, ly: number, lz: number): WireTerminalPose => ({
      position: new THREE.Vector3(lx, ly, lz).applyQuaternion(psuQuat).add(psuPos),
      normal: new THREE.Vector3(0, -0.05, 1).applyQuaternion(psuQuat).normalize(),
      isBreadboard: false,
    });
    const dmmJack = (lx: number, lz: number): WireTerminalPose => ({
      position: new THREE.Vector3(lx, 0.535, lz).applyQuaternion(dmmQuat).add(dmmPos),
      normal: new THREE.Vector3(0, 0.92, 0.35).applyQuaternion(dmmQuat).normalize(),
      isBreadboard: false,
    });
    const rackOut = (lx: number): WireTerminalPose => ({
      position: new THREE.Vector3(lx, 0.34, 1.55 * 0.5 + 0.01 + 0.17).add(rackPos),
      normal: new THREE.Vector3(0, -0.05, 1),
      isBreadboard: false,
    });
    const bbHole = (col: number, zLocal: number): WireTerminalPose => ({
      position: new THREE.Vector3(0.2 + (col - 32) * 0.092, 0.225, 0.95 + zLocal),
      normal: new THREE.Vector3(0, 1, 0),
      isBreadboard: true,
    });

    const obstacles: ChassisObstacle[] = [
      {
        id: 'PHY8240D',
        box: new THREE.Box3(
          new THREE.Vector3(-1.95, 0.08, -1.3),
          new THREE.Vector3(1.95, 2.4, 1.3),
        ).applyMatrix4(new THREE.Matrix4().compose(psuPos, psuQuat, new THREE.Vector3(1, 1, 1))),
        allowTopPass: false,
      },
      {
        id: 'DMM',
        box: new THREE.Box3(
          new THREE.Vector3(-0.96, 0, -1.43),
          new THREE.Vector3(0.96, 0.46, 1.43),
        ).applyMatrix4(new THREE.Matrix4().compose(dmmPos, dmmQuat, new THREE.Vector3(1, 1, 1))),
        allowTopPass: false,
      },
      {
        id: 'FGEN_CRO',
        box: new THREE.Box3(
          new THREE.Vector3(-1.65, 0.06, -0.775),
          new THREE.Vector3(1.65, 1.41, 0.775),
        ).applyMatrix4(new THREE.Matrix4().makeTranslation(rackPos.x, rackPos.y, rackPos.z)),
        allowTopPass: false,
      },
      {
        id: 'BREADBOARD_830',
        box: new THREE.Box3(new THREE.Vector3(-2.83, 0, -0.125), new THREE.Vector3(3.23, 0.22, 2.025)),
        allowTopPass: true,
      },
    ];

    const wires: Array<[WireTerminalPose, WireTerminalPose]> = [
      [psuOut(-0.65, 0.65, 1.48), bbHole(5, -0.74)],
      [psuOut(-1.05, 0.65, 1.48), bbHole(5, 0.86)],
      [bbHole(18, -0.56), dmmJack(0.0, 1.02)],
      [dmmJack(0.48, 1.02), bbHole(18, 0.86)],
      [rackOut(-1.32), bbHole(10, -0.56)],
      [rackOut(-0.88), bbHole(8, 0.86)],
      [rackOut(0.42), bbHole(10, -0.376)],
      [rackOut(0.88), bbHole(28, -0.56)],
      [rackOut(1.34), bbHole(12, 0.86)],
    ];

    wires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, obstacles, i);
      const hits = findCurveCollisions(curve, obstacles);
      expect(hits, `BEEE-10 wire ${i} hit obstacle: ${JSON.stringify(hits[0])}`).toEqual([]);
      for (let s = 0; s <= 32; s++) {
        const pt = curve.getPoint(s / 32);
        expect(pt.y, `BEEE-10 wire ${i} sank into floor at y=${pt.y}`).toBeGreaterThanOrEqual(0.04);
      }
    });
  });

  it('routes BEEE-05 RLC decade loop & BEEE-06 3-Phase Star/Delta patch cords with ZERO chassis intersections', () => {
    // 1. BEEE-05 RLC rack obstacles matching ACPowerBench3D
    const rlcObstacles: ChassisObstacle[] = [
      {
        id: 'AC_SIGNAL_SOURCE',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(-3.8, 0.82, -0.35), new THREE.Vector3(2.64, 1.6, 1.84)),
        allowTopPass: false,
      },
      {
        id: 'DECADE_R',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(-0.7, 0.48, 0.35), new THREE.Vector3(1.32, 0.96, 1.39)),
        allowTopPass: true,
      },
      {
        id: 'DECADE_L',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0.9, 0.48, 0.35), new THREE.Vector3(1.32, 0.96, 1.39)),
        allowTopPass: true,
      },
      {
        id: 'DECADE_C',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(2.5, 0.48, 0.35), new THREE.Vector3(1.32, 0.96, 1.39)),
        allowTopPass: true,
      },
      {
        id: 'AC_AMMETER_PHASE',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(4.65, 0.77, -0.15), new THREE.Vector3(2.29, 1.5, 1.6)),
        allowTopPass: false,
      },
    ];
    const rlcPos = (x: number, y: number, z: number, n: [number, number, number]): WireTerminalPose => ({
      position: new THREE.Vector3(x, y, z),
      normal: new THREE.Vector3(...n).normalize(),
      isBreadboard: false,
    });
    const rlcWires: Array<[WireTerminalPose, WireTerminalPose]> = [
      [rlcPos(-4.25, 0.34, 0.73, [0, 0.2, 1]), rlcPos(4.2, 0.34, 0.805, [0, 0.2, 1])],
      [rlcPos(5.1, 0.34, 0.805, [0, 0.2, 1]), rlcPos(-1.04, 1.15, 0.71, [0, 1, 0.25])],
      [rlcPos(-0.36, 1.15, 0.71, [0, 1, 0.25]), rlcPos(0.56, 1.15, 0.71, [0, 1, 0.25])],
      [rlcPos(1.24, 1.15, 0.71, [0, 1, 0.25]), rlcPos(2.16, 1.15, 0.71, [0, 1, 0.25])],
      [rlcPos(2.84, 1.15, 0.71, [0, 1, 0.25]), rlcPos(-3.35, 0.34, 0.73, [0, 0.2, 1])],
    ];
    rlcWires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, rlcObstacles, i);
      expect(findCurveCollisions(curve, rlcObstacles), `BEEE-05 wire ${i} collision`).toEqual([]);
    });

    // 2. BEEE-06 3-Phase obstacles matching ACPowerBench3D
    const tpObstacles: ChassisObstacle[] = [
      {
        id: 'THREE_PHASE_VARIAC',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(-3.4, 1.02, -0.35), new THREE.Vector3(3.2, 2.0, 1.9)),
        allowTopPass: false,
      },
      {
        id: 'THREE_PHASE_LOAD_BANK',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(1.85, 0.45, 0.0), new THREE.Vector3(5.34, 0.86, 1.9)),
        allowTopPass: true,
      },
    ];
    const tpSup = (xOff: number): WireTerminalPose => ({
      position: new THREE.Vector3(-3.4 + xOff, 0.4, 0.755),
      normal: new THREE.Vector3(0, 0.25, 1).normalize(),
      isBreadboard: false,
    });
    const tpLoad = (xOff: number): WireTerminalPose => ({
      position: new THREE.Vector3(1.85 + xOff, 0.42, 1.11),
      normal: new THREE.Vector3(0, 0.25, 1).normalize(),
      isBreadboard: false,
    });
    const tpWires: Array<[WireTerminalPose, WireTerminalPose]> = [
      [tpSup(-1.05), tpLoad(-2.15)],
      [tpSup(-0.35), tpLoad(-0.6)],
      [tpSup(0.35), tpLoad(0.95)],
      [tpLoad(-1.5), tpLoad(0.05)],
      [tpLoad(0.05), tpLoad(1.6)],
      [tpLoad(1.6), tpSup(1.05)],
    ];
    tpWires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, tpObstacles, i);
      expect(findCurveCollisions(curve, tpObstacles), `BEEE-06 wire ${i} collision`).toEqual([]);
    });

    // 3. BEEE-07 1-Phase Transformer OC/SC/Load patch cords matching MachinesBench3D
    const xfObstacles: ChassisObstacle[] = [
      {
        id: 'XF_VARIAC_CONSOLE',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(-3.6, 0.86, -0.25), new THREE.Vector3(2.64, 1.7, 1.84)),
        allowTopPass: false,
      },
      {
        id: 'XF_POWER_CORE',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0.1, 0.86, 0.05), new THREE.Vector3(2.34, 1.7, 1.68)),
        allowTopPass: true,
      },
      {
        id: 'XF_LOAD_BANK',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(3.85, 0.82, -0.15), new THREE.Vector3(2.7, 1.6, 1.7)),
        allowTopPass: false,
      },
    ];
    const xfPose = (x: number, y: number, z: number): WireTerminalPose => ({
      position: new THREE.Vector3(x, y, z + 0.17),
      normal: new THREE.Vector3(0, 0.25, 1).normalize(),
      isBreadboard: false,
    });
    const xfWires: Array<[WireTerminalPose, WireTerminalPose]> = [
      [xfPose(-4.15, 0.34, 0.66), xfPose(-0.68, 0.22, 0.88)],
      [xfPose(-3.25, 0.34, 0.66), xfPose(-0.22, 0.22, 0.88)],
      [xfPose(0.35, 0.22, 0.88), xfPose(3.4, 0.34, 0.685)],
      [xfPose(0.82, 0.22, 0.88), xfPose(4.3, 0.34, 0.685)],
    ];
    xfWires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, xfObstacles, i);
      expect(findCurveCollisions(curve, xfObstacles), `BEEE-07 wire ${i} collision`).toEqual([]);
    });
  });
});
