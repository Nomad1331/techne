import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  AMRD_02_POLYGON_BOARD,
  AMRD_03_NONCONCURRENT_BAR,
  AMRD_05_BELL_CRANK,
  AMRD_06_JIB_CRANE,
  AMRD_08_FRICTION_PLANE,
  AMRD_09_RESTITUTION,
  AMRD_10_ROBOT_DH,
} from '@techne/benches';
import { ROBOT_DH_PRESETS } from '@techne/engine';

beforeAll(() => {
  const noop = () => {};
  const fakeCtx = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === 'measureText') return () => ({ width: 20 });
        return noop;
      },
      set: () => true,
    },
  );
  vi.stubGlobal('document', {
    createElement: (tag: string) =>
      tag === 'canvas'
        ? { width: 512, height: 512, getContext: () => fakeCtx }
        : {},
  });
});

describe('AMRD 3D Kinematics, Rope Coupling & Structural Fidelity (AMRD-03..10)', () => {
  it('couples AMRD-08 block and hanging pan 1:1 (pan climbs when block slides down, drops when block slips up)', async () => {
    const { MechanicsBench3D } = await import('../src/benches/MechanicsBench.js');
    const bench = new MechanicsBench3D();
    bench.setBenchMode('mech_friction');

    const baseCfg = AMRD_08_FRICTION_PLANE.initialMechFriction!;
    // 1. SLIPPING_DOWN: 38 deg with 0.1 kg pan exceeds limiting static friction -> block slides down (-X), pan climbs UP (+Y) 1:1
    bench.syncFriction({ ...baseCfg, inclineDeg: 38, panMassKg: 0.1 });
    const b0 = bench['fricBlock'].position.x;
    const p0 = bench['fricPanGroup'].position.y;
    for (let i = 0; i < 20; i++) bench.update(0.04, 38);
    const b1 = bench['fricBlock'].position.x;
    const p1 = bench['fricPanGroup'].position.y;
    const dBlock = b1 - b0;
    const dPan = p1 - p0;
    expect(dBlock).toBeLessThan(-0.05);
    expect(dPan).toBeGreaterThan(0.05);
    expect(Math.abs(dPan + dBlock)).toBeLessThan(1e-3);

    // 2. SLIPPING_UP at shallow incline 10 deg with heavy 3.5kg pan -> block climbs UP (+X), pan drops (-Y) & never hits floor (<0.20)
    bench.syncFriction({ ...baseCfg, inclineDeg: 10, panMassKg: 3.5 });
    const bu0 = bench['fricBlock'].position.x;
    const pu0 = bench['fricPanGroup'].position.y;
    for (let i = 0; i < 20; i++) bench.update(0.04, 10);
    const bu1 = bench['fricBlock'].position.x;
    const pu1 = bench['fricPanGroup'].position.y;
    expect(bu1 - bu0).toBeGreaterThan(0.05);
    expect(pu1 - pu0).toBeLessThan(-0.05);
    expect(Math.abs((pu1 - pu0) + (bu1 - bu0))).toBeLessThan(1e-3);
    expect(pu1).toBeGreaterThan(0.2);

    // 3. Shallow 0 deg SLIPPING_UP must also keep pan clear above frBase (y = 0.15)
    bench.syncFriction({ ...baseCfg, inclineDeg: 0, panMassKg: 3.5 });
    for (let i = 0; i < 40; i++) bench.update(0.05, 0);
    expect(bench['fricPanGroup'].position.y).toBeGreaterThan(0.16);

    bench.dispose();
  });

  it('keeps AMRD-05 bell crank slotted hangers plumb vertical under gravity & AMRD-03 left-heavy beam dip direction accurate', async () => {
    const { MechanicsStaticsRigs } = await import('../src/benches/MechanicsStaticsRigs.js');
    const rigs = new MechanicsStaticsRigs();

    // Under-tensioned Bell Crank tilts CCW-down (-7 deg): world Z rotation of hanging weights must remain ~0 rad
    const bcCfg = AMRD_05_BELL_CRANK.initialMechBellCrank!;
    rigs.syncBellCrank({ ...bcCfg, springTensionN: 10 });
    rigs.bellCrankGroup.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const wg of rigs['bcWeightGroups'].slice(0, bcCfg.loads.length)) {
      wg.group.getWorldQuaternion(q);
      e.setFromQuaternion(q);
      expect(Math.abs(e.z)).toBeLessThan(1e-4);
    }

    // AMRD-03: Adding weight on LEFT (xM=0.3 < 0.5) drops LEFT end (+Z CCW tilt in right-handed coords)
    const ncCfg = structuredClone(AMRD_03_NONCONCURRENT_BAR.initialMechForceRig!);
    ncCfg.forces[2].magnitudeN = 30; // W1 at x=0.3m increased from 15N to 30N
    rigs.syncNonConcurrent(ncCfg);
    expect(rigs['ncBeamPivot'].rotation.z).toBeGreaterThan(0.05);

    // AMRD-02: Red F5 (143.13 deg) hanging pan bottom must cleanly clear Green F3 (180 deg) pulley wheel top, and F4 (270 deg) must clear frame bottom
    const fbCfg = structuredClone(AMRD_02_POLYGON_BOARD.initialMechForceRig!);
    rigs.syncForceBoard(fbCfg);
    const f3WheelTop = rigs['fbPulleys'][2].wheelMesh.position.y + 0.07;
    const f5PanBottom = rigs['fbPulleys'][4].hangerGroup.position.y - 0.011;
    const f4PanWorldBottom = rigs['fbPulleys'][3].armPivot.position.y + rigs['fbPulleys'][3].hangerGroup.position.y - 0.011;
    expect(f5PanBottom).toBeGreaterThan(f3WheelTop + 0.02);
    expect(f4PanWorldBottom).toBeGreaterThan(0.4);
  });

  it('prevents AMRD-06 Jib Crane mast piercing & depressed boom bench collision, and verifies AMRD-09 bounce apex accuracy', async () => {
    const { MechanicsStaticsRigs } = await import('../src/benches/MechanicsStaticsRigs.js');
    const { MechanicsBench3D } = await import('../src/benches/MechanicsBench.js');
    const rigs = new MechanicsStaticsRigs();

    // Depressed triangle (H=0.8, L_jib=1.6, L_tie=2.2 -> apexYM < 0) must stay above jibBase top (y=0.17)
    const jcCfg = { ...AMRD_06_JIB_CRANE.initialMechJibCrane!, postHeightM: 0.8, jibLengthM: 1.6, tieLengthM: 2.2 };
    rigs.syncJibCrane(jcCfg);
    expect(rigs['jibPostMesh'].scale.y).toBeLessThan(1.5);
    expect(rigs['jibLoadGroup'].position.y).toBeGreaterThan(0.17);

    // AMRD-09 exact analytical first rebound apex h2 = h1 * e^2 = 1.2 * 0.88^2 = 0.92928 m
    const bench = new MechanicsBench3D();
    bench.setBenchMode('mech_restitution');
    const rc = AMRD_09_RESTITUTION.initialMechRestitution!;
    bench.syncRestitution({ ...rc, mode: 'drop', restitutionE: 0.88, dropHeightM: 1.2, dropSeq: 10 });
    const tFall = Math.sqrt((2 * 1.2) / 9.81);
    const tApex1 = tFall + Math.sqrt((2 * 1.2 * 0.88 * 0.88) / 9.81);
    let simT = 0;
    while (simT < tApex1) {
      const step = Math.min(0.02, tApex1 - simT);
      bench.update(step);
      simT += step;
    }
    const ballHeightM = (bench['restBall'].position.y - 0.32) / 1.35;
    expect(ballHeightM).toBeCloseTo(1.2 * 0.88 * 0.88, 2);

    bench.dispose();
  });

  it('keeps AMRD-10 SCARA horizontal reach ring invariant when vertical quill d3 changes', async () => {
    const { MechanicsRobotBench } = await import('../src/benches/MechanicsRobotBench.js');
    const rb = new MechanicsRobotBench();
    rb.robotGroup.visible = true;
    const scara1 = ROBOT_DH_PRESETS.scara_rrpr.rows.map((r) => ({ ...r }));
    const scara2 = ROBOT_DH_PRESETS.scara_rrpr.rows.map((r, i) => (i === 2 ? { ...r, dM: 0.24 } : { ...r }));

    const baseRobot = AMRD_10_ROBOT_DH.initialMechRobot!;
    rb.syncRobot({ ...baseRobot, presetId: 'scara_rrpr', rows: scara1 });
    const ring1 = rb['reachRing'].scale.x;
    rb.syncRobot({ ...baseRobot, presetId: 'scara_rrpr', rows: scara2 });
    const ring2 = rb['reachRing'].scale.x;

    expect(ring1).toBeCloseTo(0.6 * 2.6, 5);
    expect(ring2).toBeCloseTo(ring1, 5);

    // Verify Animate FK on unchanged target pose sweeps smoothly from home -> target and draws trajectory trace
    const poseCfg = { ...baseRobot, animSeq: 1 };
    rb.syncRobot(poseCfg);
    rb.syncRobot({ ...poseCfg, animSeq: 2 });
    for (let i = 0; i < 35; i++) rb.update(0.04);
    expect(rb['tracePointCount']).toBeGreaterThan(5);
    expect(rb['animProgress']).toBe(1);
  });
});
