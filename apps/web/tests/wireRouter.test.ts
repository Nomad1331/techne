import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DMM_DIAL_DEG, cycleDmmMode } from '../src/scene/instruments3d.js';
import {
  findCurveCollisions,
  findWireToWireCollisions,
  routeAllBenchWires,
  routeBenchWire,
  type ChassisObstacle,
  type WireTerminalPose,
} from '../src/scene/wireRouter.js';

function makeTiltedDmmObstacle(dmmPos: THREE.Vector3): {
  obs: ChassisObstacle;
  jack: (lx: number, lz: number) => WireTerminalPose;
} {
  const rootM = new THREE.Matrix4().compose(
    dmmPos,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.28, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  const tiltM = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.04, 0.1),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  const worldM = rootM.multiply(tiltM);
  const localBox = new THREE.Box3(new THREE.Vector3(-0.99, 0, -1.49), new THREE.Vector3(0.99, 0.42, 1.49));
  const quat = new THREE.Quaternion().setFromRotationMatrix(worldM);

  return {
    obs: {
      id: 'DMM',
      box: localBox.clone().applyMatrix4(worldM),
      localBox,
      invMatrix: worldM.clone().invert(),
      allowTopPass: false,
    },
    jack: (lx: number, lz: number) => ({
      position: new THREE.Vector3(lx, 0.478, lz).applyMatrix4(worldM),
      normal: new THREE.Vector3(0, 0.92, 0.35).applyQuaternion(quat).normalize(),
      isBreadboard: false,
    }),
  };
}

function assertSmoothWire(
  curve: THREE.Curve<THREE.Vector3>,
  obstacles: ChassisObstacle[],
  label: string,
  minY = 0.04,
) {
  const hits = findCurveCollisions(curve, obstacles, 44).filter(
    (h) => h.obstacleId !== 'BREADBOARD_830' || h.point.y <= 0.22,
  );
  expect(hits, `${label} hit obstacle: ${JSON.stringify(hits[0])}`).toEqual([]);
  const pts: THREE.Vector3[] = [];
  for (let s = 0; s <= 44; s++) {
    const pt = curve.getPoint(s / 44);
    pts.push(pt);
    expect(pt.y, `${label} sank below floor at y=${pt.y}`).toBeGreaterThanOrEqual(minY);
  }
  for (let k = 1; k < pts.length - 1; k++) {
    const v1 = pts[k].clone().sub(pts[k - 1]);
    const v2 = pts[k + 1].clone().sub(pts[k]);
    if (v1.length() > 1e-3 && v2.length() > 1e-3) {
      const cosAng = v1.normalize().dot(v2.normalize());
      expect(cosAng, `${label} hairpin kink at sample ${k} (cos=${cosAng})`).toBeGreaterThan(0.25);
    }
  }
}

function makeAp07Rig() {
  const psuPos = new THREE.Vector3(-4.65, 0, -0.55);
  const psuQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.22, 0));
  const psuLocal = new THREE.Box3(new THREE.Vector3(-1.95, 0.08, -1.3), new THREE.Vector3(1.95, 2.4, 1.3));
  const psuWorld = new THREE.Matrix4().compose(psuPos, psuQuat, new THREE.Vector3(1, 1, 1));
  const dmmPos = new THREE.Vector3(5.15, 0.02, 0.35);
  const { obs: dmmObs, jack: dmmJack } = makeTiltedDmmObstacle(dmmPos);

  const psuOut = (lx: number, ly: number, lz: number): WireTerminalPose => ({
    position: new THREE.Vector3(lx, ly, lz).applyQuaternion(psuQuat).add(psuPos),
    normal: new THREE.Vector3(0, -0.05, 1).applyQuaternion(psuQuat).normalize(),
    isBreadboard: false,
  });

  const pdPost = (xOff: number): WireTerminalPose => ({
    position: new THREE.Vector3(0.8 + 0.72 + xOff, 0.86, -0.35 + 0.42),
    normal: new THREE.Vector3(0, -0.08, 1).normalize(),
    isBreadboard: false,
  });

  const psuBox = psuLocal.clone().applyMatrix4(psuWorld);

  const obstacles: ChassisObstacle[] = [
    { id: 'PHY8240D', box: psuBox, localBox: psuLocal, invMatrix: psuWorld.clone().invert(), allowTopPass: false },
    dmmObs,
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
      dmmVoma: dmmJack(0.49, 1.07),
      dmmCom: dmmJack(0.0, 1.07),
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
      assertSmoothWire(curve, obstacles, `AP-07 wire ${i}`);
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
    const { obs: dmmObsB10, jack: dmmJackB10 } = makeTiltedDmmObstacle(dmmPos);
    const psuLocalB10 = new THREE.Box3(new THREE.Vector3(-1.95, 0.08, -1.3), new THREE.Vector3(1.95, 2.4, 1.3));
    const psuWorldB10 = new THREE.Matrix4().compose(psuPos, psuQuat, new THREE.Vector3(1, 1, 1));
    const rackPos = new THREE.Vector3(-0.1, 0, -2.35);

    const psuOut = (lx: number, ly: number, lz: number): WireTerminalPose => ({
      position: new THREE.Vector3(lx, ly, lz).applyQuaternion(psuQuat).add(psuPos),
      normal: new THREE.Vector3(0, -0.05, 1).applyQuaternion(psuQuat).normalize(),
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
        box: psuLocalB10.clone().applyMatrix4(psuWorldB10),
        localBox: psuLocalB10,
        invMatrix: psuWorldB10.clone().invert(),
        allowTopPass: false,
      },
      dmmObsB10,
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
      [psuOut(-0.65, 0.65, 1.54), bbHole(5, -0.74)],
      [psuOut(-1.05, 0.65, 1.54), bbHole(5, 0.86)],
      [bbHole(18, -0.56), dmmJackB10(0.49, 1.07)],
      [dmmJackB10(0.0, 1.07), bbHole(18, 0.86)],
      [rackOut(-1.32), bbHole(11, -0.56)],
      [rackOut(-0.88), bbHole(8, 0.86)],
      [rackOut(0.42), bbHole(11, -0.468)],
      [rackOut(0.88), bbHole(23, -0.56)],
      [rackOut(1.34), bbHole(12, 0.86)],
      [psuOut(-0.65, 0.65, 1.54), rackOut(-1.32)], // PSU -> FGEN external in rear gutter
    ];

    wires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, obstacles, i);
      assertSmoothWire(curve, obstacles, `BEEE-10 wire ${i}`);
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
      assertSmoothWire(curve, rlcObstacles, `BEEE-05 wire ${i}`);
    });

    // 2. BEEE-06 3-Phase obstacles matching ACPowerBench3D (Cresta Variac + ME Load Bank)
    const tpObstacles: ChassisObstacle[] = [
      {
        id: 'THREE_PHASE_VARIAC',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(-3.85, 1.25, 0.05), new THREE.Vector3(1.74, 2.52, 1.58)),
        allowTopPass: false,
      },
      {
        id: 'THREE_PHASE_LOAD_BANK',
        box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0.45, 0.9, 0.1), new THREE.Vector3(3.9, 1.72, 1.84)),
        allowTopPass: true,
      },
    ];
    const tpSup = (xOff: number): WireTerminalPose => ({
      position: new THREE.Vector3(-3.85 + xOff, 2.02, 1.01),
      normal: new THREE.Vector3(0, 0.28, 1).normalize(),
      isBreadboard: false,
    });
    const tpLoad = (xOff: number): WireTerminalPose => ({
      position: new THREE.Vector3(0.45 + xOff, 1.55, 1.21),
      normal: new THREE.Vector3(0, 0.28, 1).normalize(),
      isBreadboard: false,
    });
    const tpWires: Array<[WireTerminalPose, WireTerminalPose]> = [
      [tpSup(-0.56), tpLoad(-1.56)],
      [tpSup(-0.19), tpLoad(-0.6)],
      [tpSup(0.19), tpLoad(0.36)],
      [tpLoad(-1.08), tpLoad(-0.12)],
      [tpLoad(-0.12), tpLoad(0.84)],
      [tpLoad(0.84), tpSup(0.56)],
    ];
    tpWires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, tpObstacles, i);
      assertSmoothWire(curve, tpObstacles, `BEEE-06 STAR wire ${i}`);
    });
    const deltaWires: Array<[WireTerminalPose, WireTerminalPose]> = [
      [tpSup(-0.56), tpLoad(-1.56)],
      [tpSup(-0.19), tpLoad(-0.6)],
      [tpSup(0.19), tpLoad(0.36)],
      [tpLoad(-1.08), tpLoad(-0.6)],
      [tpLoad(-0.12), tpLoad(0.36)],
      [tpLoad(0.84), tpLoad(-1.56)],
    ];
    deltaWires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, tpObstacles, i);
      assertSmoothWire(curve, tpObstacles, `BEEE-06 DELTA wire ${i}`);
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

  it('routes BEEE-02 Superposition CH1+CH2+DMM wires without vertical spikes above PHY8240D roof or sharp loops', () => {
    const psuPos = new THREE.Vector3(-5.2, 0, -0.95);
    const psuQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.24, 0));
    const dmmPos = new THREE.Vector3(4.65, 0.02, 0.55);

    const psuOut = (lx: number, ly: number, lz: number): WireTerminalPose => ({
      position: new THREE.Vector3(lx, ly, lz).applyQuaternion(psuQuat).add(psuPos),
      normal: new THREE.Vector3(0, -0.05, 1).applyQuaternion(psuQuat).normalize(),
      isBreadboard: false,
    });
    const bbHole = (col: number, zLocal: number): WireTerminalPose => ({
      position: new THREE.Vector3(0.2 + (col - 32) * 0.092, 0.225, 0.95 + zLocal),
      normal: new THREE.Vector3(0, 1, 0),
      isBreadboard: true,
    });

    const { obs: dmmObs, jack: dmmJack } = makeTiltedDmmObstacle(dmmPos);
    const psuLocalBox = new THREE.Box3(new THREE.Vector3(-1.95, 0.08, -1.3), new THREE.Vector3(1.95, 2.4, 1.3));
    const psuWorldM = new THREE.Matrix4().compose(psuPos, psuQuat, new THREE.Vector3(1, 1, 1));

    const obstacles: ChassisObstacle[] = [
      {
        id: 'PHY8240D',
        box: psuLocalBox.clone().applyMatrix4(psuWorldM),
        localBox: psuLocalBox,
        invMatrix: psuWorldM.clone().invert(),
        allowTopPass: false,
      },
      dmmObs,
      {
        id: 'BREADBOARD_830',
        box: new THREE.Box3(new THREE.Vector3(-2.83, 0, -0.125), new THREE.Vector3(3.23, 0.22, 2.025)),
        allowTopPass: true,
      },
    ];

    // All 6 BEEE-02 external leads, edge-hole leads (TOP+:50 / A63), and short 1-hole jumpers
    const b02Wires: Array<[WireTerminalPose, WireTerminalPose]> = [
      [psuOut(-0.63, 0.61, 1.54), bbHole(13, -0.56)], // CH1+ -> A13
      [psuOut(-1.02, 0.61, 1.54), bbHole(5, 0.86)],   // CH1- -> BOT-:5
      [psuOut(0.95, 0.61, 1.54), bbHole(23, 0.376)],  // CH2+ -> H23
      [psuOut(0.55, 0.61, 1.54), bbHole(26, 0.86)],   // CH2- -> BOT-:26
      [bbHole(22, -0.56), dmmJack(0.49, 1.07)],       // A22 -> DMM:VOmA
      [dmmJack(0.0, 1.07), bbHole(22, 0.86)],         // DMM:COM -> BOT-:22
      [bbHole(18, -0.192), bbHole(18, 0.192)],        // E18 -> F18 bridge jumper
      [dmmJack(0.49, 1.07), bbHole(60, -0.74)],       // DMM:VOmA -> TOP+:50
      [dmmJack(0.49, 1.07), bbHole(63, -0.56)],       // DMM:VOmA -> A63
      [psuOut(-0.63, 0.61, 1.54), dmmJack(0.49, 1.07)], // PHY8240D -> DMM direct
      [bbHole(1, -0.56), bbHole(2, -0.56)],           // Adjacent 1-hole jumper A1 -> A2
    ];

    b02Wires.forEach(([a, b], i) => {
      const curve = routeBenchWire(a, b, obstacles, i);
      assertSmoothWire(curve, obstacles, `BEEE-02 wire ${i}`);
      const maxY = Array.from({ length: 41 }, (_, s) => curve.getPoint(s / 40).y).reduce((m, y) => Math.max(m, y), 0);
      expect(maxY, `BEEE-02 wire ${i} spiked upward to y=${maxY}`).toBeLessThan(1.05);
    });
  });

  it('PASS + KNOWN-BAD-RED: resolves simultaneous multi-wire PBD capsule collisions cleanly', () => {
    const psuPos = new THREE.Vector3(-4.15, 0.02, -0.55);
    const psuQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.24, 0));
    const dmmPos = new THREE.Vector3(4.65, 0.02, 0.55);

    const psuOut = (lx: number, ly: number, lz: number): WireTerminalPose => ({
      position: new THREE.Vector3(lx, ly, lz).applyQuaternion(psuQuat).add(psuPos),
      normal: new THREE.Vector3(0, -0.05, 1).applyQuaternion(psuQuat).normalize(),
      isBreadboard: false,
    });
    const bbHole = (col: number, zLocal: number): WireTerminalPose => ({
      position: new THREE.Vector3(0.2 + (col - 32) * 0.092, 0.225, 0.95 + zLocal),
      normal: new THREE.Vector3(0, 1, 0),
      isBreadboard: true,
    });

    const { obs: dmmObs, jack: dmmJack } = makeTiltedDmmObstacle(dmmPos);
    const psuLocalBox = new THREE.Box3(new THREE.Vector3(-1.95, 0.08, -1.3), new THREE.Vector3(1.95, 2.4, 1.3));
    const psuWorldM = new THREE.Matrix4().compose(psuPos, psuQuat, new THREE.Vector3(1, 1, 1));

    const obstacles: ChassisObstacle[] = [
      {
        id: 'PHY8240D',
        box: psuLocalBox.clone().applyMatrix4(psuWorldM),
        localBox: psuLocalBox,
        invMatrix: psuWorldM.clone().invert(),
        allowTopPass: false,
      },
      dmmObs,
      {
        id: 'BREADBOARD_830',
        box: new THREE.Box3(new THREE.Vector3(-2.83, 0, -0.125), new THREE.Vector3(3.23, 0.22, 2.025)),
        allowTopPass: true,
      },
      {
        id: 'BB_COMP_DZ1',
        box: new THREE.Box3(new THREE.Vector3(-1.55, 0.25, 0.6), new THREE.Vector3(-1.05, 0.4, 0.72)),
        allowTopPass: true,
        isComponent: true,
      },
    ];

    const specList = [
      { id: 'w1', a: psuOut(-0.63, 0.61, 1.54), b: bbHole(13, -0.56), radius: 0.021 },
      { id: 'w2', a: psuOut(-1.02, 0.61, 1.54), b: bbHole(5, 0.86), radius: 0.021 },
      { id: 'w3', a: psuOut(0.95, 0.61, 1.54), b: bbHole(23, 0.376), radius: 0.021 },
      { id: 'w4', a: psuOut(0.55, 0.61, 1.54), b: bbHole(26, 0.86), radius: 0.021 },
      { id: 'w5', a: bbHole(22, -0.56), b: dmmJack(0.49, 1.07), radius: 0.021 },
      { id: 'w6', a: dmmJack(0.0, 1.07), b: bbHole(22, 0.86), radius: 0.021 },
      { id: 'wj1', a: bbHole(18, -0.192), b: bbHole(18, 0.192), radius: 0.0145 },
      { id: 'wj_over', a: bbHole(15, -0.192), b: bbHole(15, -0.56), radius: 0.0145 },
    ];

    const curves = routeAllBenchWires(specList, obstacles);
    expect(curves).toHaveLength(specList.length);
    curves.forEach((curve, idx) => {
      assertSmoothWire(curve, obstacles, `PBD wire ${specList[idx].id}`);
    });

    const wireHits = findWireToWireCollisions(
      curves.map((c, idx) => ({ id: specList[idx].id, curve: c, radius: specList[idx].radius })),
      36,
      0.002,
    );
    expect(wireHits, `Expected 0 wire-to-wire collisions, got ${JSON.stringify(wireHits)}`).toEqual([]);

    // Explicit same-corridor X-crossing test: two bench leads forced across the exact same mat corridor must separate vertically
    const crossingCurves = routeAllBenchWires(
      [
        { id: 'c1', a: psuOut(-0.63, 0.61, 1.54), b: dmmJack(0.49, 1.07), radius: 0.021 },
        { id: 'c2', a: psuOut(0.95, 0.61, 1.54), b: bbHole(5, 0.86), radius: 0.021 },
        { id: 'c3', a: bbHole(58, -0.56), b: psuOut(-1.02, 0.61, 1.54), radius: 0.021 },
      ],
      obstacles,
    );
    crossingCurves.forEach((curve, idx) => assertSmoothWire(curve, obstacles, `Crossing pair ${idx}`));
    const crossingHits = findWireToWireCollisions(
      crossingCurves.map((c, idx) => ({ id: `c${idx + 1}`, curve: c, radius: 0.021 })),
      40,
      0.002,
    );
    expect(crossingHits, `Crossing bench leads collided: ${JSON.stringify(crossingHits)}`).toEqual([]);

    // KNOWN-BAD-RED: Crossing straight wires in the same plane must trigger wire-to-wire detector
    const crossA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1, 0.2, 1),
      new THREE.Vector3(0, 0.2, 1),
      new THREE.Vector3(1, 0.2, 1),
    ]);
    const crossB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.2, 0),
      new THREE.Vector3(0, 0.2, 1),
      new THREE.Vector3(0, 0.2, 2),
    ]);
    const knownBadHits = findWireToWireCollisions([
      { id: 'crossA', curve: crossA, radius: 0.021 },
      { id: 'crossB', curve: crossB, radius: 0.021 },
    ]);
    expect(knownBadHits.length).toBeGreaterThan(0);
  });

  it('PASS: MECO DMM 603+ dial rotation steps strictly monotonically clockwise across all 8 modes', () => {
    let cur = cycleDmmMode('DC_VOLTS');
    expect(cur).toBe('OFF');
    let prevDeg = DMM_DIAL_DEG[cur];
    const seen = [cur];
    for (let i = 0; i < 7; i++) {
      cur = cycleDmmMode(cur);
      const deg = DMM_DIAL_DEG[cur];
      expect(deg, `Mode ${cur} (${deg}°) jumped counter-clockwise from ${prevDeg}°`).toBeGreaterThan(prevDeg);
      prevDeg = deg;
      seen.push(cur);
    }
    expect(seen).toHaveLength(8);
    expect(cycleDmmMode(cur)).toBe('OFF');
  });
});
