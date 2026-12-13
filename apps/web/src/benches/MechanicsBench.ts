import * as THREE from 'three';
import {
  evaluateBeamAlgorithmParity,
  solveBeamReactions,
  solveDirectCollision,
  solveInclinedFriction,
  solveRestitutionDrop,
  type BeamLoadInput,
  type FrictionSurfacePairId,
  type RestitutionMaterialId,
} from '@techne/engine';
import type {
  MechBeamConfig,
  MechBellCrankConfig,
  MechCodeBeamConfig,
  MechCodeVectorConfig,
  MechForceRigConfig,
  MechFrictionConfig,
  MechJibCraneConfig,
  MechRestitutionConfig,
  MechRobotConfig,
} from '../data/experiments.js';
import { MechanicsRobotBench } from './MechanicsRobotBench.js';
import { MechanicsStaticsRigs, tagMechPick } from './MechanicsStaticsRigs.js';

export type { MechPickAction } from './MechanicsStaticsRigs.js';

const FRICTION_COLORS: Record<FrictionSurfacePairId, { color: number; metalness: number; roughness: number }> = {
  wood_wood: { color: 0xa16207, metalness: 0.08, roughness: 0.78 },
  steel_wood: { color: 0x64748b, metalness: 0.72, roughness: 0.32 },
  brass_steel: { color: 0xd97706, metalness: 0.82, roughness: 0.25 },
  glass_glass: { color: 0x38bdf8, metalness: 0.15, roughness: 0.08 },
  custom: { color: 0x475569, metalness: 0.4, roughness: 0.5 },
};

const RESTITUTION_COLORS: Record<RestitutionMaterialId, { ball: number; anvil: number; roughness: number }> = {
  steel_steel: { ball: 0xe2e8f0, anvil: 0x64748b, roughness: 0.2 },
  glass_marble: { ball: 0x38bdf8, anvil: 0xd6d3d1, roughness: 0.12 },
  rubber_steel: { ball: 0xef4444, anvil: 0x475569, roughness: 0.65 },
  brass_wood: { ball: 0xf59e0b, anvil: 0x92400e, roughness: 0.35 },
  putty: { ball: 0x57534e, anvil: 0x334155, roughness: 0.92 },
  custom: { ball: 0xa855f7, anvil: 0x475569, roughness: 0.3 },
};

/**
 * Full AMRD Mechanics 3D Bench (Brick 17, AMRD-01..09):
 * Mounts Statics/Equilibrium rigs (01..06) alongside Beam Reactions (07),
 * Crankable Inclined Friction Rig (08), and Coefficient of Restitution Drop/Impact Tower (09).
 */
export class MechanicsBench3D {
  readonly group = new THREE.Group();
  readonly statics = new MechanicsStaticsRigs();
  readonly robotBench = new MechanicsRobotBench();
  readonly beamGroup = new THREE.Group();
  readonly frictionGroup = new THREE.Group();
  readonly restitutionGroup = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];

  private readonly darkIronMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.45 });
  private readonly steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.72 });
  private readonly brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.8 });
  private readonly cordMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  // AMRD-07 Beam refs
  private readonly beamSupportA: THREE.Group;
  private readonly beamSupportB: THREE.Group;
  private readonly beamWallBlock: THREE.Mesh;
  private readonly beamBarMesh: THREE.Mesh;
  private readonly beamHangers: Array<{ group: THREE.Group; discs: THREE.Mesh }> = [];
  private readonly beamDistBlocks: THREE.Mesh[] = [];
  private readonly beamCanvas: HTMLCanvasElement;
  private readonly beamTex: THREE.CanvasTexture;

  // AMRD-08 Friction Plane refs
  private readonly fricRampPivot = new THREE.Group();
  private readonly fricLinerMat: THREE.MeshStandardMaterial;
  private readonly fricBlock: THREE.Mesh;
  private readonly fricJackScrew: THREE.Mesh;
  private readonly fricCordHoriz: THREE.Mesh;
  private readonly fricCordVert: THREE.Mesh;
  private readonly fricPanGroup = new THREE.Group();
  private readonly fricPanDiscs: THREE.Mesh;
  private readonly fricCanvas: HTMLCanvasElement;
  private readonly fricTex: THREE.CanvasTexture;
  private fricSlideS = 0.0; // -0.9..+0.9 normalized position along ramp
  private fricVel = 0.0;
  private fricAccel = 0.0;
  private fricMotionState: 'STATIC' | 'SLIPPING_UP' | 'SLIPPING_DOWN' = 'STATIC';
  private lastFrictionKey = '';

  // AMRD-09 Restitution refs
  private readonly restDropTower = new THREE.Group();
  private readonly restCollisionTrack = new THREE.Group();
  private readonly restBallMat: THREE.MeshStandardMaterial;
  private readonly restAnvilMat: THREE.MeshStandardMaterial;
  private readonly restBall: THREE.Mesh;
  private readonly restReleaseArm = new THREE.Group();
  private readonly restMarkers: THREE.Mesh[] = [];
  private readonly restColSphere1: THREE.Mesh;
  private readonly restColSphere2: THREE.Mesh;
  private readonly restCanvas: HTMLCanvasElement;
  private readonly restTex: THREE.CanvasTexture;

  // Drop physics animation state (real physical bouncing kinematics h_k = h_1 * e^(2k))
  private dropAnimY = 1.2;
  private dropAnimVy = 0;
  private dropStartH = 1.2;
  private dropRestitution = 0.88;
  private dropMode: 'drop' | 'collision' = 'drop';
  private lastDropSeq = -1;
  private colTime = 0;
  private colParams = { u1: 2.5, u2: 0, v1: 0, v2: 0 };

  constructor() {
    this.group.visible = false;
    this.group.add(
      this.statics.forceTableGroup,
      this.statics.forceBoardGroup,
      this.statics.nonConcGroup,
      this.statics.bellCrankGroup,
      this.statics.jibCraneGroup,
      this.robotBench.robotGroup,
      this.robotBench.codeVectorGroup,
      this.beamGroup,
      this.frictionGroup,
      this.restitutionGroup,
    );
    this.interactiveObjects.push(...this.statics.interactiveObjects);

    // ── 1. AMRD-07 Parallel Force Beam Apparatus ─────────────────────────
    this.beamGroup.visible = false;
    const beamTrack = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.14, 1.3), this.darkIronMat);
    beamTrack.position.set(0, 0.07, 0);
    this.beamGroup.add(beamTrack);

    const makePedestal = () => {
      const g = new THREE.Group();
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.28), this.steelMat);
      pillar.position.set(0, 0.58, 0);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 12), this.brassMat);
      cap.position.set(0, 1.21, 0);
      g.add(pillar, cap);
      return g;
    };
    this.beamSupportA = makePedestal();
    this.beamSupportB = makePedestal();
    this.beamWallBlock = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.55, 0.65), this.darkIronMat);
    this.beamWallBlock.position.set(-2.35, 0.85, 0);

    this.beamBarMesh = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 0.26), this.steelMat);
    this.beamBarMesh.position.set(0, 1.33, 0);
    tagMechPick(this.beamBarMesh, { kind: 'beam-udl-toggle' }, 'Click Beam to Toggle Distributed UDL Load');
    this.interactiveObjects.push(this.beamBarMesh);

    this.beamGroup.add(this.beamSupportA, this.beamSupportB, this.beamWallBlock, this.beamBarMesh);

    for (let i = 0; i < 4; i++) {
      const hg = new THREE.Group();
      const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), this.brassMat);
      hook.position.set(0, -0.25, 0);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 18), this.darkIronMat);
      pan.position.set(0, -0.5, 0);
      const discs = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 0.24, 18),
        new THREE.MeshStandardMaterial({ color: i === 0 ? 0x38bdf8 : 0xf59e0b, roughness: 0.35, metalness: 0.65 }),
      );
      discs.position.set(0, -0.37, 0);
      hg.add(hook, pan, discs);
      this.beamGroup.add(hg);
      this.beamHangers.push({ group: hg, discs });
    }

    // 10 distributed UDL/UVL segmented load blocks seated cleanly atop beam
    const distMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.25 });
    for (let i = 0; i < 10; i++) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.2), distMat);
      blk.visible = false;
      this.beamGroup.add(blk);
      this.beamDistBlocks.push(blk);
    }

    this.beamCanvas = document.createElement('canvas');
    this.beamCanvas.width = 520;
    this.beamCanvas.height = 132;
    this.beamTex = new THREE.CanvasTexture(this.beamCanvas);
    const beamBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.66),
      new THREE.MeshBasicMaterial({ map: this.beamTex }),
    );
    beamBoard.position.set(0, 2.25, -0.15);
    this.beamGroup.add(beamBoard);

    // ── 2. AMRD-08 Crankable Inclined Friction Plane ─────────────────────
    this.frictionGroup.visible = false;
    const frBase = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.14, 1.3), this.darkIronMat);
    frBase.position.set(0, 0.07, 0);
    const hingeBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.72, 16), this.brassMat);
    hingeBlock.rotation.x = Math.PI / 2;
    hingeBlock.position.set(-1.55, 0.22, 0);

    // Protractor arc quadrant on side
    const arcGeo = new THREE.RingGeometry(0.95, 1.12, 32, 1, 0, Math.PI / 2.6);
    const arc = new THREE.Mesh(
      arcGeo,
      new THREE.MeshStandardMaterial({ color: 0xd97706, side: THREE.DoubleSide, roughness: 0.35, metalness: 0.7 }),
    );
    arc.position.set(-1.55, 0.22, 0.42);

    this.fricJackScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1, 14), this.brassMat);
    const crankPillow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.45), this.darkIronMat);
    crankPillow.position.set(1.38, 0.2, 0.16);
    const crankAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 12), this.steelMat);
    crankAxle.rotation.x = Math.PI / 2;
    crankAxle.position.set(1.38, 0.26, 0.22);
    const crankWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 10, 24), this.brassMat);
    crankWheel.position.set(1.38, 0.26, 0.45);
    tagMechPick(crankWheel, { kind: 'friction-angle-nudge', deltaDeg: 3 }, 'Click Leadscrew Handwheel (+3° Ramp Angle)');
    this.interactiveObjects.push(crankWheel);

    this.frictionGroup.add(crankPillow, crankAxle);

    this.fricRampPivot.position.set(-1.55, 0.22, 0);
    const rampBeam = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.12, 0.76), this.darkIronMat);
    rampBeam.position.set(1.62, -0.06, 0);
    this.fricLinerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.32 });
    const linerPlate = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.04, 0.7), this.fricLinerMat);
    linerPlate.position.set(1.62, 0.02, 0);
    tagMechPick(linerPlate, { kind: 'friction-surface-cycle' }, 'Click Friction Surface Plate to Swap Material Pair');
    this.interactiveObjects.push(linerPlate);

    const topPulley = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 20), this.brassMat);
    topPulley.rotation.x = Math.PI / 2;
    topPulley.position.set(3.26, 0.15, 0);

    this.fricBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.24, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.55 }),
    );
    this.fricBlock.position.set(1.5, 0.16, 0);
    this.fricCordHoriz = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);

    this.fricRampPivot.add(rampBeam, linerPlate, topPulley, this.fricBlock, this.fricCordHoriz);

    this.fricCordVert = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);
    const panDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.035, 18), this.steelMat);
    this.fricPanDiscs = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.24, 18),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.6 }),
    );
    this.fricPanDiscs.position.set(0, 0.12, 0);
    this.fricPanGroup.add(panDisk, this.fricPanDiscs);

    this.fricCanvas = document.createElement('canvas');
    this.fricCanvas.width = 440;
    this.fricCanvas.height = 132;
    this.fricTex = new THREE.CanvasTexture(this.fricCanvas);
    const frBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.62),
      new THREE.MeshBasicMaterial({ map: this.fricTex }),
    );
    frBoard.position.set(-0.6, 2.15, -0.35);

    this.frictionGroup.add(
      frBase,
      hingeBlock,
      arc,
      this.fricJackScrew,
      crankWheel,
      this.fricRampPivot,
      this.fricCordVert,
      this.fricPanGroup,
      frBoard,
    );

    // ── 3. AMRD-09 Coefficient of Restitution Drop Tower & Track ──────────
    this.restitutionGroup.visible = false;
    this.restBallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.2 });
    this.restAnvilMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.3 });

    // Drop Tower sub-rig
    const anvilBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.2, 28), this.restAnvilMat);
    anvilBase.position.set(-0.2, 0.1, 0);
    tagMechPick(anvilBase, { kind: 'restitution-material-cycle' }, 'Click Anvil Slab to Swap Ball/Anvil Material');
    this.interactiveObjects.push(anvilBase);

    const colStand = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.55, 16), this.steelMat);
    colStand.position.set(-0.92, 1.38, 0);
    const releaseArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.07, 0.12), this.brassMat);
    releaseArmMesh.position.set(0.36, 0.08, 0);
    tagMechPick(releaseArmMesh, { kind: 'restitution-drop' }, 'Click Release Clamp to Drop Sphere');
    this.interactiveObjects.push(releaseArmMesh);
    this.restReleaseArm.add(releaseArmMesh);
    this.restReleaseArm.position.set(-0.92, 2.1, 0);

    this.restBall = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 24), this.restBallMat);
    this.restBall.position.set(-0.2, 2.1, 0);

    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.01, 8, 24),
        new THREE.MeshBasicMaterial({ color: [0x22e56b, 0x38bdf8, 0xf59e0b][i] }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(-0.2, 0.5, 0);
      ring.visible = false;
      this.restDropTower.add(ring);
      this.restMarkers.push(ring);
    }

    this.restDropTower.add(anvilBase, colStand, this.restReleaseArm, this.restBall);

    // Dual-sphere collision track sub-rig
    const trackRail = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.55), this.darkIronMat);
    trackRail.position.set(0, 0.07, 0);
    this.restColSphere1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 24, 24), this.restBallMat);
    this.restColSphere2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.7 }),
    );
    this.restColSphere1.position.set(-1.1, 0.32, 0);
    this.restColSphere2.position.set(0.2, 0.3, 0);
    this.restCollisionTrack.add(trackRail, this.restColSphere1, this.restColSphere2);
    this.restCollisionTrack.visible = false;

    this.restCanvas = document.createElement('canvas');
    this.restCanvas.width = 440;
    this.restCanvas.height = 140;
    this.restTex = new THREE.CanvasTexture(this.restCanvas);
    const restBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 0.68),
      new THREE.MeshBasicMaterial({ map: this.restTex }),
    );
    restBoard.position.set(1.35, 1.55, -0.15);

    this.restitutionGroup.add(this.restDropTower, this.restCollisionTrack, restBoard);
  }

  getInteractiveTargets(): THREE.Object3D[] {
    return this.interactiveObjects.filter((obj) => {
      let curr: THREE.Object3D | null = obj;
      while (curr) {
        if (!curr.visible) return false;
        curr = curr.parent;
      }
      return true;
    });
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshBasicMaterial || m instanceof THREE.MeshStandardMaterial) {
            m.map?.dispose();
          }
          m.dispose();
        }
      }
    });
  }

  setBenchMode(benchType: string) {
    this.statics.forceTableGroup.visible = benchType === 'mech_force_table';
    this.statics.forceBoardGroup.visible = benchType === 'mech_force_board';
    this.statics.nonConcGroup.visible = benchType === 'mech_nonconcurrent';
    this.statics.bellCrankGroup.visible = benchType === 'mech_bell_crank';
    this.statics.jibCraneGroup.visible = benchType === 'mech_jib_crane';
    this.robotBench.robotGroup.visible = benchType === 'mech_robot_dh';
    this.robotBench.codeVectorGroup.visible = benchType === 'mech_code_vector';
    this.beamGroup.visible = benchType === 'mech_beam' || benchType === 'mech_code_beam';
    this.frictionGroup.visible = benchType === 'mech_friction';
    this.restitutionGroup.visible = benchType === 'mech_restitution';

    this.group.visible =
      this.statics.forceTableGroup.visible ||
      this.statics.forceBoardGroup.visible ||
      this.statics.nonConcGroup.visible ||
      this.statics.bellCrankGroup.visible ||
      this.statics.jibCraneGroup.visible ||
      this.robotBench.robotGroup.visible ||
      this.robotBench.codeVectorGroup.visible ||
      this.beamGroup.visible ||
      this.frictionGroup.visible ||
      this.restitutionGroup.visible;
  }

  syncRobot(cfg: MechRobotConfig) {
    this.robotBench.syncRobot(cfg);
  }

  syncCodeVector(cfg: MechCodeVectorConfig) {
    this.robotBench.syncCodeVector(cfg);
  }

  syncCodeBeam(cfg: MechCodeBeamConfig) {
    this.syncBeam(
      {
        lengthM: cfg.lengthM,
        supportStyle: 'simply_supported',
        supportAXM: cfg.supportAXM,
        supportBXM: cfg.supportBXM,
        pointLoads: [
          { id: 'W1', magnitudeN: cfg.w1N, xM: cfg.x1M, angleDeg: -90 },
          { id: 'W2', magnitudeN: cfg.w2N, xM: cfg.x2M, angleDeg: -90 },
        ],
        udlEnabled: cfg.udlNpm > 0,
        udlStartM: 0,
        udlEndM: cfg.lengthM,
        udlStartNpm: cfg.udlNpm,
        udlEndNpm: cfg.udlNpm,
        appliedMomentNm: 0,
        appliedMomentXM: 0,
      },
      cfg,
    );
  }

  syncForceRig(cfg: MechForceRigConfig) {
    if (cfg.variant === 'concurrent' || cfg.variant === 'lami') {
      this.statics.syncForceTable(cfg);
    } else if (cfg.variant === 'polygon') {
      this.statics.syncForceBoard(cfg);
    } else if (cfg.variant === 'nonconcurrent') {
      this.statics.syncNonConcurrent(cfg);
    }
  }

  syncBellCrank(cfg: MechBellCrankConfig) {
    this.statics.syncBellCrank(cfg);
  }

  syncJibCrane(cfg: MechJibCraneConfig) {
    this.statics.syncJibCrane(cfg);
  }

  syncBeam(cfg: MechBeamConfig, codeCfg?: MechCodeBeamConfig) {
    const isCant = cfg.supportStyle === 'cantilever';
    this.beamSupportA.visible = !isCant;
    this.beamSupportB.visible = !isCant;
    this.beamWallBlock.visible = isCant;

    const toSceneX = (xM: number) => ((xM / Math.max(1, cfg.lengthM)) - 0.5) * 4.4;
    if (!isCant) {
      this.beamSupportA.position.set(toSceneX(cfg.supportAXM), 0, 0);
      this.beamSupportB.position.set(toSceneX(cfg.supportBXM), 0, 0);
    }

    const supports = isCant
      ? [{ id: 'W', kind: 'fixed' as const, xM: 0 }]
      : [
          { id: 'A', kind: 'hinge' as const, xM: cfg.supportAXM },
          { id: 'B', kind: 'roller' as const, xM: cfg.supportBXM },
        ];
    const loads: BeamLoadInput[] = cfg.pointLoads.map((p) => ({
      id: p.id,
      kind: 'point',
      magnitudeN: p.magnitudeN,
      xM: p.xM,
      angleDeg: p.angleDeg,
    }));
    if (cfg.udlEnabled) {
      loads.push({
        kind: 'distributed',
        startXM: cfg.udlStartM,
        endXM: cfg.udlEndM,
        startIntensityNpm: cfg.udlStartNpm,
        endIntensityNpm: cfg.udlEndNpm,
      });
    }
    if (Math.abs(cfg.appliedMomentNm) > 1e-6) {
      loads.push({ kind: 'moment', momentNm: cfg.appliedMomentNm, xM: cfg.appliedMomentXM });
    }

    const sol = solveBeamReactions(cfg.lengthM, supports, loads);

    for (let i = 0; i < this.beamHangers.length; i++) {
      const h = this.beamHangers[i];
      const p = cfg.pointLoads[i];
      h.group.visible = Boolean(p);
      if (!p) continue;
      h.group.position.set(toSceneX(p.xM), 1.33, 0);
      const s = Math.max(0.25, Math.min(2.0, p.magnitudeN / 55));
      h.discs.scale.set(1, s, 1);
      h.discs.position.y = -0.48 + 0.12 * s;
    }

    for (let i = 0; i < this.beamDistBlocks.length; i++) {
      const blk = this.beamDistBlocks[i];
      blk.visible = cfg.udlEnabled;
      if (!cfg.udlEnabled) continue;
      const frac = (i + 0.5) / this.beamDistBlocks.length;
      const xM = cfg.udlStartM + frac * (cfg.udlEndM - cfg.udlStartM);
      const wVal = cfg.udlStartNpm + frac * (cfg.udlEndNpm - cfg.udlStartNpm);
      const hScale = Math.max(0.15, Math.min(2.2, wVal / 35));
      const spanRatio = Math.max(0.2, (cfg.udlEndM - cfg.udlStartM) / cfg.lengthM);
      blk.scale.set(spanRatio, hScale, 1);
      blk.position.set(toSceneX(xM), 1.4 + 0.12 * hScale, 0);
    }

    const ctx = this.beamCanvas.getContext('2d')!;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, 520, 132);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 514, 126);
    if (codeCfg && sol.valid) {
      const pb = evaluateBeamAlgorithmParity(codeCfg);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 16px "IBM Plex Mono", monospace';
      ctx.fillText('ALGORITHM PARITY: CODE VS STATICS ENGINE', 16, 30);
      ctx.fillStyle = pb.matched ? '#22e56b' : '#ef4444';
      ctx.font = '700 22px "IBM Plex Mono", monospace';
      ctx.fillText(
        pb.matched
          ? `MATCH · RA=${pb.engineRaN.toFixed(1)}N  RB=${pb.engineRbN.toFixed(1)}N`
          : pb.codeOk
            ? `MISMATCH · Code(${pb.userRaN.toFixed(1)},${pb.userRbN.toFixed(1)}) != (${pb.engineRaN.toFixed(1)},${pb.engineRbN.toFixed(1)})`
            : 'EXPRESSION SYNTAX / ZERO-DIV ERROR',
        16,
        72,
        488,
      );
      ctx.fillStyle = '#3fe4ff';
      ctx.font = '600 16px "IBM Plex Mono", monospace';
      ctx.fillText(`True Solver: RA=${pb.engineRaN.toFixed(2)}N  RB=${pb.engineRbN.toFixed(2)}N`, 16, 110, 488);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 17px "IBM Plex Mono", monospace';
      ctx.fillText(isCant ? 'CANTILEVER REACTIONS' : 'LOAD-CELL BEAM REACTIONS', 16, 30);
      ctx.fillStyle = '#22e56b';
      ctx.font = '700 24px "IBM Plex Mono", monospace';
      const headline = !sol.valid
        ? sol.reason ?? 'Invalid layout'
        : isCant
          ? `R_wall=${sol.supports[0].ryN.toFixed(1)}N · M=${sol.supports[0].momentNm.toFixed(1)}N·m`
          : `R_A = ${sol.supports[0].ryN.toFixed(1)} N  |  R_B = ${sol.supports[1].ryN.toFixed(1)} N`;
      ctx.fillText(headline, 16, 72, 488);
      ctx.fillStyle = '#3fe4ff';
      ctx.font = '600 16px "IBM Plex Mono", monospace';
      ctx.fillText(
        `V_max=${sol.maxAbsShearN.toFixed(1)}N · M_max=${sol.maxAbsMomentNm.toFixed(1)}N·m`,
        16,
        110,
        488,
      );
    }
    this.beamTex.needsUpdate = true;
  }

  syncFriction(cfg: MechFrictionConfig) {
    const res = solveInclinedFriction(cfg);
    const matSpec = FRICTION_COLORS[cfg.surfaceId];
    this.fricLinerMat.color.setHex(matSpec.color);
    this.fricLinerMat.metalness = matSpec.metalness;
    this.fricLinerMat.roughness = matSpec.roughness;

    const rad = (cfg.inclineDeg * Math.PI) / 180;
    this.fricRampPivot.rotation.z = rad;

    // Position leadscrew support jack strictly beneath ramp right side (x = 0.85 on ramp)
    const jackX = -1.55 + Math.cos(rad) * 2.4;
    const jackTopY = 0.22 + Math.sin(rad) * 2.4;
    this.fricJackScrew.position.set(jackX, jackTopY * 0.5, 0);
    this.fricJackScrew.scale.set(1, Math.max(0.12, jackTopY), 1);

    // Block size & pan mass discs
    const panScale = Math.max(0.15, Math.min(2.0, cfg.panMassKg / 0.8));
    this.fricPanDiscs.visible = cfg.panMassKg > 1e-4;
    this.fricPanDiscs.scale.set(1, panScale, 1);
    this.fricPanDiscs.position.y = 0.12 * panScale + 0.018;

    const fKey = `${cfg.surfaceId}|${cfg.inclineDeg.toFixed(2)}|${cfg.blockMassKg}|${cfg.panMassKg}|${cfg.muStatic}|${cfg.muKinetic}`;
    if (fKey !== this.lastFrictionKey) {
      this.lastFrictionKey = fKey;
      this.fricSlideS = 0;
      this.fricVel = 0;
    }
    this.fricMotionState = res.motionState;
    this.fricAccel = res.accelerationMps2;

    this.updateFrictionPoseMeshes(cfg.inclineDeg);

    const ctx = this.fricCanvas.getContext('2d')!;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, 440, 132);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 434, 126);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.fillText(`RAMP θ=${cfg.inclineDeg.toFixed(1)}°  |  μs=${res.muStatic.toFixed(2)} μk=${res.muKinetic.toFixed(2)}`, 14, 30, 412);
    ctx.fillStyle =
      res.motionState === 'STATIC' ? '#22e56b' : res.motionState === 'SLIPPING_UP' ? '#38bdf8' : '#f59e0b';
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.fillText(
      res.motionState === 'STATIC'
        ? 'STATIC EQUILIBRIUM'
        : `${res.motionState.replace('_', ' ')} a=${Math.abs(res.accelerationMps2).toFixed(2)} m/s²`,
      14,
      72,
      412,
    );
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px "IBM Plex Mono", monospace';
    ctx.fillText(`θ_repose=${res.angleOfReposeDeg.toFixed(1)}° · Impending Pan=${res.impendingUpwardPanMassKg.toFixed(2)} kg`, 14, 110, 412);
    this.fricTex.needsUpdate = true;
  }

  private updateFrictionPoseMeshes(inclineDeg: number) {
    const rad = (inclineDeg * Math.PI) / 180;
    const blockX = 1.5 + this.fricSlideS * 0.95;
    this.fricBlock.position.set(blockX, 0.16, 0);

    // String segment along ramp surface from block front to top pulley
    const pulleyX = 3.2;
    const strLen = Math.max(0.05, pulleyX - (blockX + 0.2));
    this.fricCordHoriz.position.set(blockX + 0.2 + strLen * 0.5, 0.16, 0);
    this.fricCordHoriz.rotation.z = Math.PI / 2;
    this.fricCordHoriz.scale.set(1, strLen, 1);

    // Hanging pan falls (panDrop grows) when block slides up-slope (fricSlideS > 0), conserving string length
    const pulleyWorldX = -1.55 + Math.cos(rad) * 3.35;
    const pulleyWorldY = 0.22 + Math.sin(rad) * 3.35;
    const panDrop = Math.max(0.18, Math.min(1.5, 0.72 + this.fricSlideS * 0.45));
    const panY = Math.max(0.22, pulleyWorldY - panDrop);
    const vLen = Math.max(0.1, pulleyWorldY - panY);
    this.fricCordVert.position.set(pulleyWorldX, panY + vLen * 0.5, 0);
    this.fricCordVert.scale.set(1, vLen, 1);
    this.fricPanGroup.position.set(pulleyWorldX, panY, 0);
  }

  syncRestitution(cfg: MechRestitutionConfig) {
    const pal = RESTITUTION_COLORS[cfg.materialId];
    this.restBallMat.color.setHex(pal.ball);
    this.restBallMat.roughness = pal.roughness;
    this.restAnvilMat.color.setHex(pal.anvil);

    this.dropMode = cfg.mode;
    this.restDropTower.visible = cfg.mode === 'drop';
    this.restCollisionTrack.visible = cfg.mode === 'collision';

    const dropSol = solveRestitutionDrop({
      materialId: cfg.materialId,
      restitutionE: cfg.restitutionE,
      dropHeightM: cfg.dropHeightM,
      bounceCount: 3,
    });

    const mScale = 1.35; // 1.0 m -> 1.35 scene units above anvil (anvil top is y = 0.2)
    const releaseY = 0.2 + 0.11 + cfg.dropHeightM * mScale;
    this.restReleaseArm.position.set(-0.92, releaseY, 0);

    for (let i = 0; i < this.restMarkers.length; i++) {
      const m = this.restMarkers[i];
      const hk = dropSol.bounceHeightsM[i] ?? 0;
      m.visible = hk > 0.03;
      m.position.set(-0.2, 0.2 + 0.05 + hk * mScale, 0);
    }

    if (cfg.dropSeq !== this.lastDropSeq || Math.abs(this.dropStartH - cfg.dropHeightM) > 1e-4) {
      this.lastDropSeq = cfg.dropSeq;
      this.dropStartH = cfg.dropHeightM;
      this.dropRestitution = dropSol.restitutionE;
      this.dropAnimY = cfg.dropHeightM;
      this.dropAnimVy = 0;
      this.colTime = 0;
    } else {
      this.dropRestitution = dropSol.restitutionE;
    }

    const colSol = solveDirectCollision({
      m1Kg: cfg.m1Kg,
      u1Mps: cfg.u1Mps,
      m2Kg: cfg.m2Kg,
      u2Mps: cfg.u2Mps,
      restitutionE: dropSol.restitutionE,
    });
    this.colParams = { u1: cfg.u1Mps, u2: cfg.u2Mps, v1: colSol.v1Mps, v2: colSol.v2Mps };

    const ctx = this.restCanvas.getContext('2d')!;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, 440, 140);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 434, 134);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.fillText(
      cfg.mode === 'drop'
        ? `DROP h₁=${cfg.dropHeightM.toFixed(2)} m · e=${dropSol.restitutionE.toFixed(2)}`
        : `1D IMPACT · m₁=${cfg.m1Kg}kg m₂=${cfg.m2Kg}kg · e=${dropSol.restitutionE.toFixed(2)}`,
      14,
      30,
      412,
    );
    ctx.fillStyle = '#22e56b';
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.fillText(
      cfg.mode === 'drop'
        ? `h₂=${dropSol.firstReboundHeightM.toFixed(3)}m · h₃=${(dropSol.bounceHeightsM[1] ?? 0).toFixed(3)}m`
        : `v₁=${colSol.v1Mps.toFixed(2)} m/s  |  v₂=${colSol.v2Mps.toFixed(2)} m/s`,
      14,
      74,
      412,
    );
    ctx.fillStyle = '#3fe4ff';
    ctx.font = '600 16px "IBM Plex Mono", monospace';
    ctx.fillText(
      cfg.mode === 'drop'
        ? `KE Lost = ${(dropSol.energyLossFraction * 100).toFixed(1)}% per bounce`
        : `Δp=${(colSol.momentumAfterKgMps - colSol.momentumBeforeKgMps).toExponential(0)} · ΔK=${colSol.kineticEnergyLostJ.toFixed(2)}J`,
      14,
      114,
      412,
    );
    this.restTex.needsUpdate = true;
  }

  update(dt: number, inclineDeg = 20) {
    if (!this.group.visible) return;
    const clampedDt = Math.min(dt, 0.05);
    this.robotBench.update(clampedDt);

    if (this.frictionGroup.visible) {
      if (this.fricMotionState !== 'STATIC') {
        this.fricVel += this.fricAccel * clampedDt * 0.65;
        this.fricSlideS += this.fricVel * clampedDt;
        if (this.fricSlideS < -0.95 || this.fricSlideS > 0.95) {
          this.fricSlideS = this.fricMotionState === 'SLIPPING_DOWN' ? 0.55 : -0.55;
          this.fricVel = 0;
        }
        this.updateFrictionPoseMeshes(inclineDeg);
      }
    }

    if (this.restitutionGroup.visible) {
      if (this.dropMode === 'drop') {
        if (this.dropAnimY > 0.002 || Math.abs(this.dropAnimVy) > 0.08) {
          this.dropAnimVy -= 9.81 * clampedDt;
          this.dropAnimY += this.dropAnimVy * clampedDt;
          if (this.dropAnimY <= 0) {
            this.dropAnimY = 0;
            this.dropAnimVy = Math.abs(this.dropAnimVy) * this.dropRestitution;
            if (this.dropAnimVy < 0.12) {
              this.dropAnimVy = 0;
            }
          }
        }
        const mScale = 1.35;
        this.restBall.position.set(-0.2, 0.2 + 0.11 + this.dropAnimY * mScale, 0);
      } else {
        this.colTime = (this.colTime + clampedDt) % 2.4;
        const tHit = 0.8;
        let x1: number;
        let x2: number;
        if (this.colTime < tHit) {
          const tau = this.colTime - tHit;
          x1 = -0.17 + this.colParams.u1 * tau * 0.35;
          x2 = 0.17 + this.colParams.u2 * tau * 0.35;
        } else {
          const tau = this.colTime - tHit;
          x1 = -0.17 + this.colParams.v1 * tau * 0.35;
          x2 = 0.17 + this.colParams.v2 * tau * 0.35;
        }
        this.restColSphere1.position.set(Math.max(-1.65, Math.min(1.65, x1)), 0.32, 0);
        this.restColSphere2.position.set(Math.max(-1.65, Math.min(1.65, x2)), 0.3, 0);
      }
    }
  }
}
