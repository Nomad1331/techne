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
import { createSlottedWeightRig, updateSlottedWeightRig, type SlottedWeightRig } from './slottedWeights3d.js';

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
  private readonly hardwoodMat = new THREE.MeshStandardMaterial({ color: 0x854d1e, roughness: 0.52, metalness: 0.08 });
  private readonly laminateMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.06 });
  private readonly aluminumMat = new THREE.MeshStandardMaterial({ color: 0xd0d7e0, roughness: 0.32, metalness: 0.78 });
  private readonly cordMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  // AMRD-07 / AMRD-12 Beam & Clock-Dial Compression Scale refs
  private readonly beamSupportA: THREE.Group;
  private readonly beamSupportB: THREE.Group;
  private readonly beamSpringColA: THREE.Mesh;
  private readonly beamSpringColB: THREE.Mesh;
  private readonly beamNeedleA: THREE.Group;
  private readonly beamNeedleB: THREE.Group;
  private readonly beamDialCanvasA: HTMLCanvasElement;
  private readonly beamDialTexA: THREE.CanvasTexture;
  private readonly beamDialCanvasB: HTMLCanvasElement;
  private readonly beamDialTexB: THREE.CanvasTexture;
  private readonly beamWallGroup = new THREE.Group();
  private readonly beamWallMomentArc: THREE.Mesh;
  private readonly beamBarMesh: THREE.Mesh;
  private readonly beamRulerTex: THREE.CanvasTexture;
  private readonly beamHangers: Array<{ group: THREE.Group; collar: THREE.Group; hook: THREE.Mesh; weightRig: SlottedWeightRig }> = [];
  private readonly beamDistBlocks: THREE.Mesh[] = [];
  private readonly beamEngineArrowA: { shaft: THREE.Mesh; head: THREE.Mesh };
  private readonly beamEngineArrowB: { shaft: THREE.Mesh; head: THREE.Mesh };
  private readonly beamCodeArrowA: { shaft: THREE.Mesh; head: THREE.Mesh };
  private readonly beamCodeArrowB: { shaft: THREE.Mesh; head: THREE.Mesh };
  private readonly beamCanvas: HTMLCanvasElement;
  private readonly beamTex: THREE.CanvasTexture;

  // AMRD-08 Friction Plane refs
  private readonly fricRampPivot = new THREE.Group();
  private readonly fricLinerMat: THREE.MeshStandardMaterial;
  private readonly fricBlock: THREE.Mesh;
  private readonly fricJackScrew: THREE.Mesh;
  private readonly fricCrankWheel: THREE.Mesh;
  private readonly fricTopPulley: THREE.Mesh;
  private readonly fricNeedle: THREE.Mesh;
  private readonly fricCordHoriz: THREE.Mesh;
  private readonly fricCordVert: THREE.Mesh;
  private readonly fricPanGroup = new THREE.Group();
  private readonly fricPanWeightRig: SlottedWeightRig;
  private readonly fricCanvas: HTMLCanvasElement;
  private readonly fricTex: THREE.CanvasTexture;
  private fricSlideS = 0.0; // -0.85..+0.85 normalized position along ramp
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
  private readonly restReleaseJaw: THREE.Mesh;
  private readonly restMarkers: THREE.Mesh[] = [];
  private readonly restColSphere1: THREE.Mesh;
  private readonly restColSphere2: THREE.Mesh;
  private readonly restCanvas: HTMLCanvasElement;
  private readonly restTex: THREE.CanvasTexture;

  // Drop physics analytical state (exact h_k = h_1 * e^(2k) piecewise parabola)
  private dropElapsed = 0;
  private dropReleaseAnim = 0;
  private dropStartH = 1.2;
  private dropRestitution = 0.88;
  private dropMode: 'drop' | 'collision' = 'drop';
  private lastDropSeq = -1;
  private colTime = 0;
  private colParams = { u1: 2.5, u2: 0, v1: 0, v2: 0, valid: true };

  constructor() {
    this.group.visible = false;
    this.group.add(
      this.statics.forceTableGroup,
      this.statics.wallBoardGroup,
      this.statics.bellCrankGroup,
      this.statics.jibCraneGroup,
      this.robotBench.robotGroup,
      this.robotBench.codeVectorGroup,
      this.beamGroup,
      this.frictionGroup,
      this.restitutionGroup,
    );
    this.interactiveObjects.push(...this.statics.interactiveObjects);

    // ── 1. AMRD-07 & AMRD-12 Simply Supported 100cm Beam Apparatus (img2) ─
    this.beamGroup.visible = false;
    const beamTrack = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.12, 1.18), this.darkIronMat);
    beamTrack.position.set(0, 0.08, 0);
    const beamTopDeck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.03, 0.98), this.laminateMat);
    beamTopDeck.position.set(0, 0.15, 0);
    const beamPlaqueCanvas = document.createElement('canvas');
    beamPlaqueCanvas.width = 480;
    beamPlaqueCanvas.height = 48;
    const bpCtx = beamPlaqueCanvas.getContext('2d')!;
    bpCtx.fillStyle = '#0f172a';
    bpCtx.fillRect(0, 0, 480, 48);
    bpCtx.strokeStyle = '#94a3b8';
    bpCtx.lineWidth = 3;
    bpCtx.strokeRect(2, 2, 476, 44);
    bpCtx.fillStyle = '#f8fafc';
    bpCtx.font = 'bold 21px "IBM Plex Mono", monospace';
    bpCtx.textAlign = 'center';
    bpCtx.textBaseline = 'middle';
    bpCtx.fillText('SIMPLY SUPPORTED BEAM APPARATUS', 240, 24);
    const beamPlaqueTex = new THREE.CanvasTexture(beamPlaqueCanvas);
    beamPlaqueTex.colorSpace = THREE.SRGBColorSpace;
    const beamPlaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 0.105),
      new THREE.MeshBasicMaterial({ map: beamPlaqueTex }),
    );
    beamPlaque.position.set(0, 0.085, 0.596);
    this.beamGroup.add(beamTrack, beamTopDeck, beamPlaque);

    const pedPts = [
      new THREE.Vector2(0.25, 0.165),
      new THREE.Vector2(0.23, 0.21),
      new THREE.Vector2(0.16, 0.24),
      new THREE.Vector2(0.11, 0.30),
      new THREE.Vector2(0.14, 0.34),
      new THREE.Vector2(0.0, 0.34),
    ];
    const makeClockBalanceSupport = (which: 'A' | 'B') => {
      const g = new THREE.Group();
      const flaredBase = new THREE.Mesh(new THREE.LatheGeometry(pedPts, 24), this.aluminumMat);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.08), this.aluminumMat);
      wingL.position.set(-0.22, 0.28, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.08), this.aluminumMat);
      wingR.position.set(0.22, 0.28, 0);

      // Vertical analog clock compression balance drum centered at y = 0.65
      const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.13, 32), this.steelMat);
      casing.rotation.x = Math.PI / 2;
      casing.position.set(0, 0.65, 0);
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.024, 12, 32), this.aluminumMat);
      bezel.position.set(0, 0.65, 0.068);

      const dialCanvas = document.createElement('canvas');
      dialCanvas.width = 512;
      dialCanvas.height = 512;
      const dialTex = new THREE.CanvasTexture(dialCanvas);
      dialTex.colorSpace = THREE.SRGBColorSpace;
      dialTex.anisotropy = 4;
      const dialFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.304, 40),
        new THREE.MeshBasicMaterial({ map: dialTex }),
      );
      dialFace.position.set(0, 0.65, 0.070);

      // Rotating black clock pointer needle + brass spindle
      const needlePivot = new THREE.Group();
      needlePivot.position.set(0, 0.65, 0.078);
      const needleBlade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.23, 0.01), this.darkIronMat);
      needleBlade.position.set(0, 0.085, 0);
      const centerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 14), this.brassMat);
      centerCap.rotation.x = Math.PI / 2;
      needlePivot.add(needleBlade, centerCap);

      // Upper plunger stem supporting wooden beam knife-edge cradle
      const springCol = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.34, 14), this.aluminumMat);
      springCol.position.set(0, 1.09, 0);
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.28), this.darkIronMat);
      saddle.position.set(0, 1.24, 0);

      g.add(flaredBase, wingL, wingR, casing, bezel, dialFace, needlePivot, springCol, saddle);
      tagMechPick(g, { kind: 'beam-support-drag', which }, `Drag Left/Right Clock Balance Support ${which}`);
      this.interactiveObjects.push(g);
      return { g, springCol, needlePivot, dialCanvas, dialTex };
    };
    const supA = makeClockBalanceSupport('A');
    const supB = makeClockBalanceSupport('B');
    this.beamSupportA = supA.g;
    this.beamSpringColA = supA.springCol;
    this.beamNeedleA = supA.needlePivot;
    this.beamDialCanvasA = supA.dialCanvas;
    this.beamDialTexA = supA.dialTex;
    this.beamSupportB = supB.g;
    this.beamSpringColB = supB.springCol;
    this.beamNeedleB = supB.needlePivot;
    this.beamDialCanvasB = supB.dialCanvas;
    this.beamDialTexB = supB.dialTex;

    const wallMast = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.55, 0.65), this.darkIronMat);
    wallMast.position.set(-2.35, 0.92, 0);
    const clampJawTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.34), this.steelMat);
    clampJawTop.position.set(-2.22, 1.42, 0);
    const clampJawBot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.34), this.steelMat);
    clampJawBot.position.set(-2.22, 1.24, 0);
    this.beamWallMomentArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.022, 8, 22, Math.PI * 1.25),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    // Position strictly in front of wallMast (z=+0.325) so M_wall reaction arc stays clearly visible
    this.beamWallMomentArc.position.set(-2.32, 1.36, 0.355);
    this.beamWallMomentArc.rotation.z = Math.PI * 0.35;
    const momentArcHead = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 12), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    momentArcHead.position.set(0.24 * Math.cos(Math.PI * 1.25), 0.24 * Math.sin(Math.PI * 1.25), 0);
    momentArcHead.rotation.z = Math.PI * 1.25;
    this.beamWallMomentArc.add(momentArcHead);
    this.beamWallGroup.add(wallMast, clampJawTop, clampJawBot, this.beamWallMomentArc);

    const beamSteelSpine = new THREE.Mesh(new THREE.BoxGeometry(4.62, 0.035, 0.24), this.darkIronMat);
    beamSteelSpine.position.set(0, 1.275, 0);
    this.beamBarMesh = new THREE.Mesh(new THREE.BoxGeometry(4.62, 0.095, 0.22), this.hardwoodMat);
    this.beamBarMesh.position.set(0, 1.34, 0);
    // Top square notches along the 100cm wooden beam (every 5 cm across -50..0..+50)
    for (let k = -10; k <= 10; k++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.02, 0.23), this.darkIronMat);
      notch.position.set(k * 0.22, 1.385, 0);
      this.beamGroup.add(notch);
    }

    const rulerCanvas = document.createElement('canvas');
    rulerCanvas.width = 768;
    rulerCanvas.height = 64;
    this.beamRulerTex = new THREE.CanvasTexture(rulerCanvas);
    this.beamRulerTex.colorSpace = THREE.SRGBColorSpace;
    const beamScaleStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(4.56, 0.088),
      new THREE.MeshBasicMaterial({ map: this.beamRulerTex }),
    );
    beamScaleStrip.position.set(0, 1.34, 0.114);
    tagMechPick(this.beamBarMesh, { kind: 'beam-udl-toggle' }, 'Click Wooden Beam to Toggle Distributed UDL Load');
    this.interactiveObjects.push(this.beamBarMesh);

    const makeArrowPair = (color: number) => {
      const mat = new THREE.MeshBasicMaterial({ color });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 10), mat);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.13, 12), mat);
      shaft.visible = false;
      head.visible = false;
      this.beamGroup.add(shaft, head);
      return { shaft, head };
    };
    this.beamEngineArrowA = makeArrowPair(0x22e56b);
    this.beamEngineArrowB = makeArrowPair(0x22e56b);
    this.beamCodeArrowA = makeArrowPair(0xef4444);
    this.beamCodeArrowB = makeArrowPair(0xef4444);

    this.beamGroup.add(this.beamSupportA, this.beamSupportB, this.beamWallGroup, beamSteelSpine, this.beamBarMesh, beamScaleStrip);

    // Draggable black steel rectangular stirrup frames + slotted silver 50g/100g/200g weights
    for (let i = 0; i < 4; i++) {
      const hg = new THREE.Group();
      const collar = new THREE.Group();
      const cTop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.27), this.darkIronMat);
      cTop.position.set(0, 0.072, 0);
      const cFront = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.19, 0.028), this.darkIronMat);
      cFront.position.set(0, -0.015, 0.125);
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.19, 0.028), this.darkIronMat);
      cBack.position.set(0, -0.015, -0.125);
      const cBot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.27), this.darkIronMat);
      cBot.position.set(0, -0.105, 0);
      collar.add(cTop, cFront, cBack, cBot);

      const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 8), this.steelMat);
      hook.position.set(0, -0.145, 0);

      const weightRig = createSlottedWeightRig({ radius: 0.092, stemLen: 0.28, accentColor: i === 0 ? 0x38bdf8 : 0xf59e0b });
      weightRig.group.position.set(0, -0.18, 0);

      tagMechPick(collar, { kind: 'beam-load-drag', index: i }, `Drag Stirrup W${i + 1} along 100cm Beam`);
      tagMechPick(weightRig.group, { kind: 'beam-load-drag', index: i }, `Drag Slotted Weight W${i + 1} along Beam`);
      this.interactiveObjects.push(collar, weightRig.group);

      hg.add(collar, hook, weightRig.group);
      this.beamGroup.add(hg);
      this.beamHangers.push({ group: hg, collar, hook, weightRig });
    }

    // 10 distributed UDL/UVL segmented load blocks seated flush atop beam top (y = 1.39)
    const distMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.25 });
    for (let i = 0; i < 10; i++) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.2), distMat);
      blk.visible = false;
      this.beamGroup.add(blk);
      this.beamDistBlocks.push(blk);
    }

    this.beamCanvas = document.createElement('canvas');
    this.beamCanvas.width = 620;
    this.beamCanvas.height = 148;
    this.beamTex = new THREE.CanvasTexture(this.beamCanvas);
    this.beamTex.colorSpace = THREE.SRGBColorSpace;
    const beamBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.65, 0.64),
      new THREE.MeshBasicMaterial({ map: this.beamTex }),
    );
    beamBoard.position.set(0, 2.28, -0.15);
    this.beamGroup.add(beamBoard);

    // ── 2. AMRD-08 Crankable Inclined Friction Plane ─────────────────────
    // Elevated pedestal oy=1.36 keeps hanging pan >= 0.20 clear above frBase (y=0.15) even at 0 deg SLIPPING_UP!
    this.frictionGroup.visible = false;
    const frBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 1.35), this.darkIronMat);
    frBase.position.set(-0.1, 0.08, 0);
    const pivotPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.21, 0.72), this.steelMat);
    pivotPedestal.position.set(-1.35, 0.755, 0);
    const hingeBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.76, 16), this.brassMat);
    hingeBlock.rotation.x = Math.PI / 2;
    hingeBlock.position.set(-1.35, 1.36, 0);

    // Graduated 0..60 deg brass protractor arc + ramp pointer needle
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 256;
    pCanvas.height = 256;
    const pCtx = pCanvas.getContext('2d')!;
    pCtx.fillStyle = '#b45309';
    pCtx.fillRect(0, 0, 256, 256);
    pCtx.strokeStyle = '#fef3c7';
    pCtx.fillStyle = '#fef3c7';
    pCtx.font = 'bold 16px "IBM Plex Mono", monospace';
    for (let deg = 0; deg <= 60; deg += 5) {
      const r = (deg * Math.PI) / 180;
      const len = deg % 15 === 0 ? 28 : 16;
      const px0 = 24 + Math.cos(r) * (205 - len);
      const py0 = 232 - Math.sin(r) * (205 - len);
      const px1 = 24 + Math.cos(r) * 205;
      const py1 = 232 - Math.sin(r) * 205;
      pCtx.lineWidth = deg % 15 === 0 ? 3 : 1.5;
      pCtx.beginPath(); pCtx.moveTo(px0, py0); pCtx.lineTo(px1, py1); pCtx.stroke();
      if (deg % 15 === 0) {
        pCtx.fillText(`${deg}°`, 24 + Math.cos(r) * 145 - 10, 232 - Math.sin(r) * 145);
      }
    }
    const pTex = new THREE.CanvasTexture(pCanvas);
    pTex.colorSpace = THREE.SRGBColorSpace;
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.90, 32, 1, 0, Math.PI / 2.6),
      new THREE.MeshBasicMaterial({ map: pTex, side: THREE.DoubleSide }),
    );
    arc.position.set(-1.35, 1.36, 0.42);
    const arcStand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.21, 0.08), this.steelMat);
    arcStand.position.set(-0.55, 0.755, 0.42);
    this.fricNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.028, 0.025), new THREE.MeshBasicMaterial({ color: 0x22e56b }));

    // Leadscrew jack centered cleanly at x=-0.10 below ramp (clear of hanging pan at x=-0.05..+1.45!)
    this.fricJackScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1, 14), this.brassMat);
    const crankPillow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.44), this.darkIronMat);
    crankPillow.position.set(-0.10, 0.32, 0.14);
    const crankAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 12), this.steelMat);
    crankAxle.rotation.x = Math.PI / 2;
    crankAxle.position.set(-0.10, 0.34, 0.32);
    this.fricCrankWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 10, 24), this.brassMat);
    const crankSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.035), this.steelMat);
    this.fricCrankWheel.add(crankSpoke);
    this.fricCrankWheel.position.set(-0.10, 0.34, 0.52);
    tagMechPick(this.fricCrankWheel, { kind: 'friction-angle-nudge', deltaDeg: 3 }, 'Click Leadscrew Handwheel (+3° Ramp Angle)');
    this.interactiveObjects.push(this.fricCrankWheel);

    this.frictionGroup.add(pivotPedestal, arcStand, crankPillow, crankAxle);

    this.fricRampPivot.position.set(-1.35, 1.36, 0);
    const rampBeam = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.12, 0.76), this.darkIronMat);
    rampBeam.position.set(1.32, -0.06, 0);
    this.fricLinerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.32 });
    const linerPlate = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.04, 0.7), this.fricLinerMat);
    linerPlate.position.set(1.32, 0.02, 0);
    const lowerBumper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.5), this.brassMat);
    lowerBumper.position.set(0.58, 0.08, 0);
    const upperBumper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.5), this.brassMat);
    upperBumper.position.set(2.05, 0.08, 0);
    tagMechPick(linerPlate, { kind: 'friction-surface-cycle' }, 'Click Friction Surface Plate to Swap Material Pair');
    this.interactiveObjects.push(linerPlate);

    const pulleyClevis = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.14), this.darkIronMat);
    pulleyClevis.position.set(2.62, 0.06, 0);
    this.fricTopPulley = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 20), this.brassMat);
    this.fricTopPulley.rotation.x = Math.PI / 2;
    this.fricTopPulley.position.set(2.68, 0.14, 0);
    const pulleySpoke = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.06), this.darkIronMat);
    this.fricTopPulley.add(pulleySpoke);

    this.fricBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.24, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.55 }),
    );
    this.fricBlock.position.set(1.30, 0.16, 0);
    this.fricCordHoriz = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);

    this.fricRampPivot.add(rampBeam, linerPlate, lowerBumper, upperBumper, pulleyClevis, this.fricTopPulley, this.fricBlock, this.fricCordHoriz);

    this.fricCordVert = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);
    const panBail = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.22, 8), this.steelMat);
    panBail.position.set(0, 0.11, 0);
    this.fricPanWeightRig = createSlottedWeightRig({ radius: 0.108, stemLen: 0.22, accentColor: 0xf59e0b });
    this.fricPanWeightRig.group.position.set(0, 0.225, 0);
    this.fricPanGroup.add(panBail, this.fricPanWeightRig.group);

    this.fricCanvas = document.createElement('canvas');
    this.fricCanvas.width = 480;
    this.fricCanvas.height = 140;
    this.fricTex = new THREE.CanvasTexture(this.fricCanvas);
    this.fricTex.colorSpace = THREE.SRGBColorSpace;
    const frBoardPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.45, 0.08), this.steelMat);
    frBoardPost.position.set(-0.55, 1.35, -0.78);
    const frBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.62),
      new THREE.MeshBasicMaterial({ map: this.fricTex }),
    );
    frBoard.position.set(-0.55, 2.65, -0.73);

    this.frictionGroup.add(
      frBase,
      hingeBlock,
      arc,
      this.fricNeedle,
      this.fricJackScrew,
      this.fricCrankWheel,
      this.fricRampPivot,
      this.fricCordVert,
      this.fricPanGroup,
      frBoardPost,
      frBoard,
    );

    // ── 3. AMRD-09 Coefficient of Restitution Drop Tower & Track ──────────
    this.restitutionGroup.visible = false;
    this.restBallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.2 });
    this.restAnvilMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.3 });

    // Drop Tower sub-rig seated flush on ESD mat (y = 0.01) with tall 1.8m ruler strip
    const towerFoot = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.0), this.darkIronMat);
    towerFoot.position.set(-0.5, 0.05, 0);
    const anvilBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.2, 28), this.restAnvilMat);
    anvilBase.position.set(-0.2, 0.11, 0);
    tagMechPick(anvilBase, { kind: 'restitution-material-cycle' }, 'Click Anvil Slab to Swap Ball/Anvil Material');
    this.interactiveObjects.push(anvilBase);

    const colStand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.15, 0.11), this.steelMat);
    colStand.position.set(-0.92, 1.665, 0);

    const rulerC = document.createElement('canvas');
    rulerC.width = 128;
    rulerC.height = 1024;
    const ruCtx = rulerC.getContext('2d')!;
    ruCtx.fillStyle = '#0f172a';
    ruCtx.fillRect(0, 0, 128, 1024);
    ruCtx.strokeStyle = '#38bdf8';
    ruCtx.fillStyle = '#e2e8f0';
    ruCtx.font = 'bold 20px "IBM Plex Mono", monospace';
    // Match height h in [0..2.0m] to world Y_bottom = 0.21 + h * 1.35 across strip [0.21 .. 2.91]
    for (let cm = 0; cm <= 200; cm += 10) {
      const frac = cm / 200;
      const py = 1012 - frac * 990;
      const major = cm % 50 === 0;
      ruCtx.lineWidth = major ? 4 : 2;
      ruCtx.beginPath(); ruCtx.moveTo(0, py); ruCtx.lineTo(major ? 56 : 32, py); ruCtx.stroke();
      if (major) {
        ruCtx.fillText(`${(cm / 100).toFixed(1)}m`, 62, py + 7);
      }
    }
    const rulerTex = new THREE.CanvasTexture(rulerC);
    rulerTex.colorSpace = THREE.SRGBColorSpace;
    const rulerStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 2.7),
      new THREE.MeshBasicMaterial({ map: rulerTex }),
    );
    rulerStrip.position.set(-0.85, 1.56, 0.06);

    this.restReleaseJaw = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.12), this.brassMat);
    this.restReleaseJaw.position.set(0.36, 0.15, 0);
    tagMechPick(this.restReleaseJaw, { kind: 'restitution-drop' }, 'Click Release Clamp to Drop Sphere');
    this.interactiveObjects.push(this.restReleaseJaw);
    this.restReleaseArm.add(this.restReleaseJaw);
    this.restReleaseArm.position.set(-0.92, 1.83, 0);

    this.restBall = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 24), this.restBallMat);
    this.restBall.position.set(-0.2, 1.94, 0);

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

    this.restDropTower.add(towerFoot, anvilBase, colStand, rulerStrip, this.restReleaseArm, this.restBall);

    // Dual-sphere collision air-track sub-rig with grooved rails & end bumpers
    const trackRail = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.58), this.darkIronMat);
    trackRail.position.set(0, 0.08, 0);
    const railGrooveF = new THREE.Mesh(new THREE.BoxGeometry(3.76, 0.04, 0.06), this.steelMat);
    railGrooveF.position.set(0, 0.16, 0.16);
    const railGrooveB = new THREE.Mesh(new THREE.BoxGeometry(3.76, 0.04, 0.06), this.steelMat);
    railGrooveB.position.set(0, 0.16, -0.16);
    const bumperL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.45), this.brassMat);
    bumperL.position.set(-1.82, 0.25, 0);
    const bumperR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.45), this.brassMat);
    bumperR.position.set(1.82, 0.25, 0);
    this.restColSphere1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 24, 24), this.restBallMat);
    this.restColSphere2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.7 }),
    );
    this.restColSphere1.position.set(-1.1, 0.33, 0);
    this.restColSphere2.position.set(0.2, 0.31, 0);
    this.restCollisionTrack.add(trackRail, railGrooveF, railGrooveB, bumperL, bumperR, this.restColSphere1, this.restColSphere2);
    this.restCollisionTrack.visible = false;

    this.restCanvas = document.createElement('canvas');
    this.restCanvas.width = 480;
    this.restCanvas.height = 148;
    this.restTex = new THREE.CanvasTexture(this.restCanvas);
    this.restTex.colorSpace = THREE.SRGBColorSpace;
    const restBoardPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.55, 0.08), this.steelMat);
    restBoardPost.position.set(1.35, 0.85, -0.18);
    const restBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 0.68),
      new THREE.MeshBasicMaterial({ map: this.restTex }),
    );
    restBoard.position.set(1.35, 1.65, -0.13);

    this.restitutionGroup.add(this.restDropTower, this.restCollisionTrack, restBoardPost, restBoard);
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
      const disposeRig = obj.userData.disposeSlottedRig as (() => void) | undefined;
      if (disposeRig) disposeRig();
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
    this.statics.wallBoardGroup.visible = benchType === 'mech_force_board' || benchType === 'mech_nonconcurrent';
    this.statics.bellCrankGroup.visible = benchType === 'mech_bell_crank';
    this.statics.jibCraneGroup.visible = benchType === 'mech_jib_crane';
    this.robotBench.robotGroup.visible = benchType === 'mech_robot_dh';
    this.robotBench.codeVectorGroup.visible = benchType === 'mech_code_vector';
    this.beamGroup.visible = benchType === 'mech_beam' || benchType === 'mech_code_beam';
    this.frictionGroup.visible = benchType === 'mech_friction';
    this.restitutionGroup.visible = benchType === 'mech_restitution';

    this.group.visible =
      this.statics.forceTableGroup.visible ||
      this.statics.wallBoardGroup.visible ||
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
    if (cfg.variant === 'concurrent' || cfg.variant === 'polygon') {
      this.statics.syncForceTable(cfg);
    } else if (cfg.variant === 'nonconcurrent' || cfg.variant === 'lami') {
      this.statics.syncWallBoard(cfg);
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
    this.beamWallGroup.visible = isCant;

    const toSceneX = (xM: number) => ((xM / Math.max(0.5, cfg.lengthM)) - 0.5) * 4.4;
    if (!isCant) {
      this.beamSupportA.position.set(toSceneX(cfg.supportAXM), 0, 0);
      this.beamSupportB.position.set(toSceneX(cfg.supportBXM), 0, 0);
    }

    // Redraw graduated beam scale face (-50..0..+50 cm on 1m apparatus, or 0..L m on AMRD-12)
    const rCtx = (this.beamRulerTex.image as HTMLCanvasElement).getContext('2d')!;
    const isCmScale = cfg.lengthM <= 1.25;
    rCtx.fillStyle = isCmScale ? '#fde68a' : '#cbd5e1';
    rCtx.fillRect(0, 0, 768, 64);
    rCtx.strokeStyle = '#0f172a';
    rCtx.fillStyle = '#0f172a';
    rCtx.font = 'bold 17px "IBM Plex Mono", monospace';
    rCtx.textAlign = 'center';
    if (isCmScale) {
      const halfCm = Math.round((cfg.lengthM * 100) / 2);
      for (let k = -halfCm; k <= halfCm; k += 5) {
        const px = 16 + ((k + halfCm) / (halfCm * 2)) * 736;
        const major = k % 10 === 0;
        rCtx.lineWidth = major ? 3 : 1.5;
        rCtx.beginPath(); rCtx.moveTo(px, 0); rCtx.lineTo(px, major ? 26 : 16); rCtx.stroke();
        if (major) rCtx.fillText(`${Math.abs(k)}`, px, 50);
      }
    } else {
      const steps = Math.max(4, Math.round(cfg.lengthM));
      for (let i = 0; i <= steps * 2; i++) {
        const mVal = (i / (steps * 2)) * cfg.lengthM;
        const px = 16 + (i / (steps * 2)) * 736;
        const major = i % 2 === 0;
        rCtx.lineWidth = major ? 3 : 1.5;
        rCtx.beginPath(); rCtx.moveTo(px, 0); rCtx.lineTo(px, major ? 26 : 16); rCtx.stroke();
        if (major) rCtx.fillText(`${mVal.toFixed(0)}m`, px, 50);
      }
    }
    this.beamRulerTex.needsUpdate = true;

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

    const maxDialN = isCmScale ? 25 : 250;
    const drawClockDial = (
      canvas: HTMLCanvasElement,
      tex: THREE.CanvasTexture,
      springCol: THREE.Mesh,
      needle: THREE.Group,
      label: string,
      valN: number,
    ) => {
      const comp = Math.max(0.84, Math.min(1.02, 1.0 - (valN / maxDialN) * 0.14));
      springCol.scale.set(1, comp, 1);
      const frac = Math.max(-0.08, Math.min(1.05, valN / maxDialN));
      needle.rotation.z = -frac * Math.PI * 1.7;

      const dCtx = canvas.getContext('2d')!;
      const cx = 256;
      const cy = 256;
      dCtx.clearRect(0, 0, 512, 512);
      dCtx.fillStyle = '#f8f5ec';
      dCtx.beginPath();
      dCtx.arc(cx, cy, 250, 0, Math.PI * 2);
      dCtx.fill();

      // Concentric N graduation arc starting at 12 o'clock sweeping CW 306 deg
      dCtx.strokeStyle = '#334155';
      dCtx.lineWidth = 3;
      dCtx.beginPath();
      dCtx.arc(cx, cy, 224, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.7);
      dCtx.stroke();

      const tickSteps = 25;
      for (let t = 0; t <= tickSteps; t++) {
        const ang = -Math.PI / 2 + (t / tickSteps) * Math.PI * 1.7;
        const major = t % 5 === 0;
        const rIn = major ? 184 : 204;
        dCtx.strokeStyle = '#0f172a';
        dCtx.lineWidth = major ? 5 : 2.5;
        dCtx.beginPath();
        dCtx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
        dCtx.lineTo(cx + Math.cos(ang) * 224, cy + Math.sin(ang) * 224);
        dCtx.stroke();
        if (major) {
          const val = (t / tickSteps) * maxDialN;
          dCtx.fillStyle = '#0f172a';
          dCtx.font = 'bold 34px "IBM Plex Mono", monospace';
          dCtx.textAlign = 'center';
          dCtx.textBaseline = 'middle';
          dCtx.fillText(`${val.toFixed(0)}`, cx + Math.cos(ang) * 144, cy + Math.sin(ang) * 144);
        }
      }
      dCtx.fillStyle = '#475569';
      dCtx.font = 'bold 22px "IBM Plex Mono", monospace';
      dCtx.textAlign = 'center';
      dCtx.fillText(`${label} (N)`, cx, cy + 88);
      dCtx.fillStyle = '#047857';
      dCtx.font = 'bold 34px "IBM Plex Mono", monospace';
      dCtx.fillText(`${valN.toFixed(2)} N`, cx, cy + 132);
      tex.needsUpdate = true;
    };

    const raTrue = !isCant && sol.valid ? sol.supports[0]?.ryN ?? 0 : 0;
    const rbTrue = !isCant && sol.valid ? sol.supports[1]?.ryN ?? 0 : 0;
    if (!isCant) {
      drawClockDial(this.beamDialCanvasA, this.beamDialTexA, this.beamSpringColA, this.beamNeedleA, 'DIAL A', raTrue);
      drawClockDial(this.beamDialCanvasB, this.beamDialTexB, this.beamSpringColB, this.beamNeedleB, 'DIAL B', rbTrue);
    } else if (sol.valid) {
      this.beamWallMomentArc.visible = Math.abs(sol.supports[0]?.momentNm ?? 0) > 1e-3;
    }

    for (let i = 0; i < this.beamHangers.length; i++) {
      const h = this.beamHangers[i];
      const p = cfg.pointLoads[i];
      h.group.visible = Boolean(p);
      if (!p) continue;
      h.group.position.set(toSceneX(p.xM), 1.33, 0);
      const hasMass = p.magnitudeN > 1e-4;
      h.hook.visible = hasMass;
      updateSlottedWeightRig(h.weightRig, p.magnitudeN, { hideWhenZero: true });
    }

    for (let i = 0; i < this.beamDistBlocks.length; i++) {
      const blk = this.beamDistBlocks[i];
      if (!cfg.udlEnabled) {
        blk.visible = false;
        continue;
      }
      const frac = (i + 0.5) / this.beamDistBlocks.length;
      const xM = cfg.udlStartM + frac * (cfg.udlEndM - cfg.udlStartM);
      const wVal = cfg.udlStartNpm + frac * (cfg.udlEndNpm - cfg.udlStartNpm);
      if (wVal <= 1e-4) {
        blk.visible = false;
        continue;
      }
      blk.visible = true;
      const hScale = Math.max(0.12, Math.min(2.2, wVal / 35));
      const spanRatio = Math.max(0.1, (cfg.udlEndM - cfg.udlStartM) / cfg.lengthM);
      blk.scale.set(spanRatio, hScale, 1);
      // Seat flush on top of beamBarMesh (1.33 + 0.06 = 1.39)
      blk.position.set(toSceneX(xM), 1.39 + 0.12 * hScale, 0);
    }

    const updateReactionVec = (arrow: { shaft: THREE.Mesh; head: THREE.Mesh }, xM: number, forceN: number, zOff: number, show: boolean) => {
      if (!show || Math.abs(forceN) < 0.2) {
        arrow.shaft.visible = false;
        arrow.head.visible = false;
        return;
      }
      const xS = toSceneX(xM);
      const len = Math.max(0.22, Math.min(0.85, Math.abs(forceN) / 140));
      const dir = new THREE.Vector3(0, forceN >= 0 ? 1 : -1, 0);
      const pStart = new THREE.Vector3(xS, 1.44, zOff);
      const pEnd = pStart.clone().addScaledVector(dir, len);
      const diff = pEnd.clone().sub(pStart);
      arrow.shaft.visible = true;
      arrow.shaft.position.copy(pStart).addScaledVector(diff, 0.5);
      arrow.shaft.scale.set(1, len, 1);
      arrow.shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      arrow.head.visible = true;
      arrow.head.position.copy(pEnd);
      arrow.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    };

    const pb = codeCfg ? evaluateBeamAlgorithmParity(codeCfg) : null;
    updateReactionVec(this.beamEngineArrowA, isCant ? 0 : cfg.supportAXM, isCant ? (sol.supports[0]?.ryN ?? 0) : raTrue, -0.06, sol.valid);
    updateReactionVec(this.beamEngineArrowB, cfg.supportBXM, rbTrue, -0.06, sol.valid && !isCant);
    updateReactionVec(
      this.beamCodeArrowA,
      cfg.supportAXM,
      pb?.userRaN ?? 0,
      0.16,
      Boolean(pb && pb.codeOk && !pb.matched),
    );
    updateReactionVec(
      this.beamCodeArrowB,
      cfg.supportBXM,
      pb?.userRbN ?? 0,
      0.16,
      Boolean(pb && pb.codeOk && !pb.matched),
    );

    const ctx = this.beamCanvas.getContext('2d')!;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, 620, 148);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 614, 142);
    if (pb) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 17px "IBM Plex Mono", monospace';
      ctx.fillText('ALGORITHM PARITY: CODE VS STATICS ENGINE', 16, 30);
      ctx.fillStyle = pb.matched ? '#22e56b' : '#ef4444';
      ctx.font = '700 21px "IBM Plex Mono", monospace';
      ctx.fillText(
        pb.matched
          ? `MATCH · RA=${pb.engineRaN.toFixed(1)}N · RB=${pb.engineRbN.toFixed(1)}N`
          : pb.codeOk
            ? `MISMATCH · Code RA=${pb.userRaN.toFixed(1)}N RB=${pb.userRbN.toFixed(1)}N`
            : 'SYNTAX / DIVISION-BY-ZERO ERROR',
        16,
        74,
        588,
      );
      ctx.fillStyle = '#3fe4ff';
      ctx.font = '600 16px "IBM Plex Mono", monospace';
      ctx.fillText(
        sol.valid
          ? `True Solver: RA=${pb.engineRaN.toFixed(2)}N  RB=${pb.engineRbN.toFixed(2)}N`
          : `Layout Invalid: ${sol.reason ?? ''}`,
        16,
        118,
        588,
      );
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 17px "IBM Plex Mono", monospace';
      ctx.fillText(isCant ? 'CANTILEVER FIXED WALL REACTIONS' : 'LOAD-CELL BEAM REACTIONS', 16, 30);
      ctx.fillStyle = sol.valid ? '#22e56b' : '#ef4444';
      ctx.font = '700 24px "IBM Plex Mono", monospace';
      const headline = !sol.valid
        ? sol.reason ?? 'Invalid layout'
        : isCant
          ? `R_wall=${sol.supports[0].ryN.toFixed(1)}N · M_wall=${sol.supports[0].momentNm.toFixed(1)}N·m`
          : `R_A = ${sol.supports[0].ryN.toFixed(1)} N  |  R_B = ${sol.supports[1].ryN.toFixed(1)} N`;
      ctx.fillText(headline, 16, 74, 588);
      ctx.fillStyle = '#3fe4ff';
      ctx.font = '600 16px "IBM Plex Mono", monospace';
      ctx.fillText(
        `V_max=${sol.maxAbsShearN.toFixed(1)}N · M_max=${sol.maxAbsMomentNm.toFixed(1)}N·m`,
        16,
        118,
        588,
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

    // Protractor pointer needle tracks ramp angle cleanly; crankWheel turns proportionally
    this.fricNeedle.position.set(-1.35 + Math.cos(rad) * 0.43, 1.36 + Math.sin(rad) * 0.43, 0.445);
    this.fricNeedle.rotation.z = rad;
    this.fricCrankWheel.rotation.z = cfg.inclineDeg * 0.18;

    // Seat telescoping jack screw between crank pillow (x=-0.10, y=0.45) and underside of ramp beam (local y=-0.12)
    const collarLocalX = 1.25;
    const pBaseCollar = new THREE.Vector3(-0.10, 0.44, 0);
    const pRampUnderside = new THREE.Vector3(
      -1.35 + Math.cos(rad) * collarLocalX - (-0.12) * Math.sin(rad),
      1.36 + Math.sin(rad) * collarLocalX + (-0.12) * Math.cos(rad),
      0,
    );
    const jDir = pRampUnderside.clone().sub(pBaseCollar);
    const jLen = Math.max(0.1, jDir.length());
    this.fricJackScrew.position.copy(pBaseCollar).addScaledVector(jDir, 0.5);
    this.fricJackScrew.scale.set(1, jLen, 1);
    this.fricJackScrew.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), jDir.normalize());

    // Update slotted silver weight discs on friction pan (isKg = true)
    updateSlottedWeightRig(this.fricPanWeightRig, cfg.panMassKg, { isKg: true, hideWhenZero: true });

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
    ctx.fillRect(0, 0, 480, 140);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 474, 134);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 17px "IBM Plex Mono", monospace';
    ctx.fillText(`RAMP θ=${cfg.inclineDeg.toFixed(1)}° | μs=${res.muStatic.toFixed(2)} μk=${res.muKinetic.toFixed(2)}`, 14, 30, 452);
    ctx.fillStyle =
      res.motionState === 'STATIC' ? '#22e56b' : res.motionState === 'SLIPPING_UP' ? '#38bdf8' : '#f59e0b';
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.fillText(
      res.motionState === 'STATIC'
        ? 'STATIC EQUILIBRIUM'
        : `${res.motionState.replace('_', ' ')} a=${Math.abs(res.accelerationMps2).toFixed(2)} m/s²`,
      14,
      74,
      452,
    );
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 16px "IBM Plex Mono", monospace';
    ctx.fillText(`Repose θ=${res.angleOfReposeDeg.toFixed(1)}° · Impending Pan=${res.impendingUpwardPanMassKg.toFixed(2)} kg`, 14, 114, 452);
    this.fricTex.needsUpdate = true;
  }

  private updateFrictionPoseMeshes(inclineDeg: number) {
    const rad = (inclineDeg * Math.PI) / 180;
    // Block displacement along ramp: fricSlideS in [-0.85, +0.85] -> +-0.357 scene units
    const blockX = 1.30 + this.fricSlideS * 0.42;
    this.fricBlock.position.set(blockX, 0.16, 0);

    // Pulley center is local (2.68, 0.14, 0) inside fricRampPivot (-1.35, 1.22, 0), radius r_p = 0.09:
    // Upper tangent groove enters at local (2.68, 0.23, 0); outer right rim exits cleanly at (P_c.x + 0.09, P_c.y, 0).
    const blockEyeLocalX = blockX + 0.19;
    const pulleyTopLocalX = 2.68;
    const horizLen = Math.max(0.05, pulleyTopLocalX - blockEyeLocalX);
    this.fricCordHoriz.position.set(blockEyeLocalX + horizLen * 0.5, 0.20, 0);
    this.fricCordHoriz.rotation.z = Math.PI / 2;
    this.fricCordHoriz.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(pulleyTopLocalX - blockEyeLocalX, 0.23 - 0.16, 0).normalize(),
    );
    this.fricCordHoriz.scale.set(1, Math.hypot(pulleyTopLocalX - blockEyeLocalX, 0.07), 1);

    // Pulley wheel spins physically: clockwise when block goes down (-s -> pan climbs up), CCW when pan falls
    this.fricTopPulley.rotation.y = blockX / 0.09;

    // 1:1 inextensible cord conservation: L_cord = horizLen + panDrop === constant (1.92)
    // When block slides DOWN (-s, horizLen grows), panDrop shrinks -> pan CLIMBS UP by the exact same arc length!
    const pulleyCenterWorld = new THREE.Vector3(
      -1.35 + 2.68 * Math.cos(rad) - 0.14 * Math.sin(rad),
      1.36 + 2.68 * Math.sin(rad) + 0.14 * Math.cos(rad),
      0,
    );
    const L_cord = 1.92;
    const panDrop = Math.max(0.36, L_cord - horizLen);
    const bailTopY = pulleyCenterWorld.y - panDrop;
    const panGroupY = bailTopY - 0.22; // panBail top sits at local y=+0.22
    const tangentX = pulleyCenterWorld.x + 0.09;
    const vLen = Math.max(0.08, pulleyCenterWorld.y - bailTopY);
    this.fricCordVert.position.set(tangentX, bailTopY + vLen * 0.5, 0);
    this.fricCordVert.scale.set(1, vLen, 1);
    this.fricPanGroup.position.set(tangentX, panGroupY, 0);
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

    const anvilTopY = 0.21;
    const ballR = 0.11;
    const mScale = 1.35; // 1.0 m -> 1.35 scene units above anvil top (y=0.21)
    const releaseBottomY = anvilTopY + cfg.dropHeightM * mScale;
    this.restReleaseArm.position.set(-0.92, releaseBottomY, 0);

    for (let i = 0; i < this.restMarkers.length; i++) {
      const m = this.restMarkers[i];
      const hk = dropSol.bounceHeightsM[i] ?? 0;
      m.visible = hk > 0.03;
      // Align bounce rings to exact ball-bottom apex height (anvilTopY + h_k * mScale)
      m.position.set(-0.2, anvilTopY + hk * mScale, 0);
    }

    if (cfg.dropSeq !== this.lastDropSeq || Math.abs(this.dropStartH - cfg.dropHeightM) > 1e-4) {
      this.lastDropSeq = cfg.dropSeq;
      this.dropStartH = cfg.dropHeightM;
      this.dropRestitution = dropSol.restitutionE;
      this.dropElapsed = 0;
      this.dropReleaseAnim = 0.28;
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
    this.colParams = { u1: cfg.u1Mps, u2: cfg.u2Mps, v1: colSol.v1Mps, v2: colSol.v2Mps, valid: colSol.valid };

    const ctx = this.restCanvas.getContext('2d')!;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, 480, 148);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 474, 142);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.fillText(
      cfg.mode === 'drop'
        ? `DROP h₁=${cfg.dropHeightM.toFixed(2)} m · e=${dropSol.restitutionE.toFixed(2)}`
        : `1D IMPACT · m₁=${cfg.m1Kg}kg m₂=${cfg.m2Kg}kg · e=${dropSol.restitutionE.toFixed(2)}`,
      14,
      30,
      452,
    );
    ctx.fillStyle = cfg.mode === 'collision' && !colSol.valid ? '#f59e0b' : '#22e56b';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.fillText(
      cfg.mode === 'drop'
        ? `h₂=${dropSol.firstReboundHeightM.toFixed(3)}m · h₃=${(dropSol.bounceHeightsM[1] ?? 0).toFixed(3)}m`
        : !colSol.valid
          ? 'SET u₁ > u₂ FOR 1D IMPACT'
          : `v₁=${colSol.v1Mps.toFixed(2)} m/s  |  v₂=${colSol.v2Mps.toFixed(2)} m/s`,
      14,
      74,
      452,
    );
    ctx.fillStyle = '#3fe4ff';
    ctx.font = '600 16px "IBM Plex Mono", monospace';
    ctx.fillText(
      cfg.mode === 'drop'
        ? `KE Lost = ${(dropSol.energyLossFraction * 100).toFixed(1)}% per bounce`
        : !colSol.valid
          ? `Currently u₁=${cfg.u1Mps.toFixed(1)} <= u₂=${cfg.u2Mps.toFixed(1)}`
          : `Δp=${(colSol.momentumAfterKgMps - colSol.momentumBeforeKgMps).toExponential(0)} · ΔK=${colSol.kineticEnergyLostJ.toFixed(2)}J`,
      14,
      116,
      452,
    );
    this.restTex.needsUpdate = true;
    this.restBall.position.set(-0.2, anvilTopY + ballR + cfg.dropHeightM * mScale, 0);
  }

  update(dt: number, inclineDeg = 20) {
    if (!this.group.visible) return;
    const clampedDt = Math.min(dt, 0.05);
    this.robotBench.update(clampedDt);

    if (this.frictionGroup.visible) {
      if (this.fricMotionState !== 'STATIC') {
        this.fricVel += this.fricAccel * clampedDt * 0.55;
        this.fricSlideS += this.fricVel * clampedDt;
        // Arrest cleanly against lower ramp stopper (-0.85) or upper bumper (+0.85) without mid-ramp teleporting
        if (this.fricSlideS <= -0.85) {
          this.fricSlideS = -0.85;
          this.fricVel = 0;
        } else if (this.fricSlideS >= 0.85) {
          this.fricSlideS = 0.85;
          this.fricVel = 0;
        }
        this.updateFrictionPoseMeshes(inclineDeg);
      }
    }

    if (this.restitutionGroup.visible) {
      if (this.dropMode === 'drop') {
        this.dropElapsed += clampedDt;
        if (this.dropReleaseAnim > 0) {
          this.dropReleaseAnim = Math.max(0, this.dropReleaseAnim - clampedDt);
          this.restReleaseJaw.position.y = 0.15 + (0.28 - this.dropReleaseAnim) * 0.25;
        } else {
          this.restReleaseJaw.position.y = 0.15;
        }

        // Exact analytical piecewise parabolic bounce trajectory h_k = h_1 * e^(2k) (framerate-independent)
        const g = 9.81;
        const h1 = this.dropStartH;
        const e = this.dropRestitution;
        const t0 = Math.sqrt((2 * h1) / g);
        let heightM = 0;
        if (this.dropElapsed < t0) {
          heightM = Math.max(0, h1 - 0.5 * g * this.dropElapsed * this.dropElapsed);
        } else if (e > 0.02) {
          let rem = this.dropElapsed - t0;
          for (let k = 1; k <= 16; k++) {
            const hk = h1 * Math.pow(e, 2 * k);
            if (hk < 0.002) {
              heightM = 0;
              break;
            }
            const th = Math.sqrt((2 * hk) / g);
            const dur = 2 * th;
            if (rem < dur) {
              const u = rem - th;
              heightM = Math.max(0, hk - 0.5 * g * u * u);
              break;
            }
            rem -= dur;
          }
        }
        this.restBall.position.set(-0.2, 0.21 + 0.11 + heightM * 1.35, 0);
      } else {
        if (!this.colParams.valid) {
          this.restColSphere1.position.set(-0.85, 0.33, 0);
          this.restColSphere2.position.set(0.35, 0.31, 0);
          return;
        }
        const maxSpd = Math.max(1, Math.abs(this.colParams.u1), Math.abs(this.colParams.u2), Math.abs(this.colParams.v1), Math.abs(this.colParams.v2));
        const vizScale = Math.min(0.35, 1.05 / maxSpd);
        this.colTime = (this.colTime + clampedDt) % 2.4;
        const tHit = 0.85;
        const tau = this.colTime - tHit;
        let x1 = this.colTime < tHit ? -0.17 + this.colParams.u1 * tau * vizScale : -0.17 + this.colParams.v1 * tau * vizScale;
        let x2 = this.colTime < tHit ? 0.17 + this.colParams.u2 * tau * vizScale : 0.17 + this.colParams.v2 * tau * vizScale;
        // Preserve non-overlapping separation >= R1 + R2 = 0.34 at track end bumpers [-1.56, +1.56]
        const maxX2 = 1.56;
        const minX1 = -1.56;
        if (x2 > maxX2) x2 = maxX2;
        if (x1 < minX1) x1 = minX1;
        if (x2 - x1 < 0.34) {
          if (x2 >= maxX2 - 1e-4) x1 = x2 - 0.34;
          else x2 = x1 + 0.34;
        }
        this.restColSphere1.position.set(x1, 0.33, 0);
        this.restColSphere2.position.set(x2, 0.31, 0);
      }
    }
  }
}
