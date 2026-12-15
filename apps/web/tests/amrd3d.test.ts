import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  AMRD_01_FORCE_TABLE,
  AMRD_02_POLYGON_BOARD,
  AMRD_03_NONCONCURRENT_BAR,
  AMRD_04_LAMI_TABLE,
  AMRD_05_BELL_CRANK,
  AMRD_06_JIB_CRANE,
  AMRD_07_BEAM_REACTIONS,
  AMRD_08_FRICTION_PLANE,
  AMRD_09_RESTITUTION,
  AMRD_10_ROBOT_DH,
} from '@techne/benches';
import { ROBOT_DH_PRESETS } from '@techne/engine';
import { decomposeSlottedMassGrams } from '../src/benches/slottedWeights3d.js';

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

  it('keeps AMRD-01 & AMRD-02 on circular Force Table, AMRD-03 & AMRD-04 on Hanging Wall Board, AMRD-05 plumb & +X lever, AMRD-07 clock dials, and silver 50g/100g/200g slotted weights', async () => {
    const { MechanicsStaticsRigs } = await import('../src/benches/MechanicsStaticsRigs.js');
    const { MechanicsBench3D } = await import('../src/benches/MechanicsBench.js');
    const rigs = new MechanicsStaticsRigs();
    const bench = new MechanicsBench3D();

    // 1. AMRD-01 & AMRD-02 both map to circular Force Table with slotted silver plates
    expect(AMRD_01_FORCE_TABLE.benchType).toBe('mech_force_table');
    expect(AMRD_02_POLYGON_BOARD.benchType).toBe('mech_force_table');
    bench.setBenchMode('mech_force_table');
    expect(bench.statics.forceTableGroup.visible).toBe(true);
    expect(bench.statics.wallBoardGroup.visible).toBe(false);

    rigs.syncForceTable(AMRD_02_POLYGON_BOARD.initialMechForceRig!);
    const f3Angle = rigs['ftPulleys'][2].armPivot.rotation.y;
    const f5Angle = rigs['ftPulleys'][4].armPivot.rotation.y;
    const f3Tip = new THREE.Vector3(Math.cos(f3Angle) * 1.82, 0, -Math.sin(f3Angle) * 1.82);
    const f5Tip = new THREE.Vector3(Math.cos(f5Angle) * 1.82, 0, -Math.sin(f5Angle) * 1.82);
    expect(f3Tip.distanceTo(f5Tip)).toBeGreaterThan(0.8);
    expect(decomposeSlottedMassGrams(400)).toEqual([200, 100, 50]); // 50g hanger + 200+100+50 = 400g

    // 2. AMRD-03 & AMRD-04 both share Hanging Wall Board (top-left/top-right corner pulleys + bottom-center free weight)
    expect(AMRD_04_LAMI_TABLE.benchType).toBe('mech_force_board');
    expect(AMRD_03_NONCONCURRENT_BAR.benchType).toBe('mech_nonconcurrent');
    bench.setBenchMode('mech_force_board');
    expect(bench.statics.wallBoardGroup.visible).toBe(true);
    rigs.syncWallBoard(AMRD_04_LAMI_TABLE.initialMechForceRig!);
    expect(rigs['wbLeftPulleyGroup'].position.x).toBeLessThan(-1.65);
    expect(rigs['wbRightPulleyGroup'].position.x).toBeGreaterThan(1.65);
    expect(rigs['wbPlateHangers'][0].weightRig.group.position.y).toBeLessThan(0.56);

    bench.setBenchMode('mech_nonconcurrent');
    expect(bench.statics.wallBoardGroup.visible).toBe(true);
    const ncCfg = structuredClone(AMRD_03_NONCONCURRENT_BAR.initialMechForceRig!);
    ncCfg.forces[2].magnitudeN = 20; // Increase left plate weight (xM=0.25 < 0.5) -> plate dips left (+Z CCW)
    rigs.syncWallBoard(ncCfg);
    expect(rigs['wbPlatePivot'].rotation.z).toBeGreaterThan(0.05);

    // 3. AMRD-05 img1 replica: horizontal right arm (+X), left spring tension, plumb vertical slotted silver weights, and spring rod tracking collar on tilt
    const bcCfg = AMRD_05_BELL_CRANK.initialMechBellCrank!;
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const collarWorld = new THREE.Vector3();
    for (const tension of [10, 35]) {
      rigs.syncBellCrank({ ...bcCfg, springTensionN: tension });
      rigs.bellCrankGroup.updateMatrixWorld(true);
      rigs['bcVertCollar'].getWorldPosition(collarWorld);
      const rodLen = Math.abs(collarWorld.x - (-1.06));
      expect(Math.abs(rigs['bcSpringRod'].position.y - collarWorld.y)).toBeLessThan(1e-3);
      expect(Math.abs(rigs['bcSpringRod'].scale.y - rodLen)).toBeLessThan(1e-3);
      expect(Math.abs(rigs['bcSpringRod'].position.x - (collarWorld.x + -1.06) * 0.5)).toBeLessThan(1e-3);
      for (const wg of rigs['bcWeightGroups'].slice(0, bcCfg.loads.length)) {
        wg.group.getWorldQuaternion(q);
        e.setFromQuaternion(q);
        expect(Math.abs(e.z)).toBeLessThan(1e-4);
      }
    }
    expect(rigs['bcWeightGroups'][0].group.position.x).toBeGreaterThan(0.2);

    // 4. AMRD-07 img2 replica: 100cm (-50..+50cm) beam + rotating clock balance needles + slotted weights
    expect(AMRD_07_BEAM_REACTIONS.initialMechBeam!.lengthM).toBe(1.0);
    bench.setBenchMode('mech_beam');
    bench.syncBeam(AMRD_07_BEAM_REACTIONS.initialMechBeam!);
    expect(bench['beamNeedleA'].rotation.z).toBeLessThan(-0.5);
    expect(bench['beamNeedleB'].rotation.z).toBeLessThan(bench['beamNeedleA'].rotation.z);
    bench.dispose();
  });

  it('prevents AMRD-06 Jib Crane mast piercing & depressed boom bench collision, and verifies AMRD-09 bounce apex accuracy', async () => {
    const { MechanicsStaticsRigs } = await import('../src/benches/MechanicsStaticsRigs.js');
    const { MechanicsBench3D } = await import('../src/benches/MechanicsBench.js');
    const rigs = new MechanicsStaticsRigs();

    // Depressed triangle (H=0.8, L_jib=1.6, L_tie=2.2 -> apexYM < 0) must stay above jibBase top (y=0.17)
    const jcCfg = { ...AMRD_06_JIB_CRANE.initialMechJibCrane!, postHeightM: 0.8, jibLengthM: 1.6, tieLengthM: 2.2 };
    rigs.syncJibCrane(jcCfg);
    expect(rigs['jibPostMesh'].scale.y).toBeLessThan(1.5);
    expect(rigs['jibWeightRig'].group.position.y + rigs['jibWeightRig'].panY).toBeGreaterThan(0.17);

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
