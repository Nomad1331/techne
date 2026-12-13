import * as THREE from 'three';
import {
  solveBellCrankLever,
  solveCoplanarSystem,
  solveJibCrane,
  solveLamiTheorem,
} from '@techne/engine';
import type {
  MechBellCrankConfig,
  MechForceRigConfig,
  MechJibCraneConfig,
} from '../data/experiments.js';

export type MechPickAction =
  | { kind: 'force-select'; index: number }
  | { kind: 'bell-tension-nudge'; deltaN: number }
  | { kind: 'jib-load-cycle' }
  | { kind: 'jib-tie-nudge'; deltaM: number }
  | { kind: 'friction-surface-cycle' }
  | { kind: 'friction-angle-nudge'; deltaDeg: number }
  | { kind: 'restitution-drop' }
  | { kind: 'restitution-material-cycle' }
  | { kind: 'beam-udl-toggle' };

export function tagMechPick(obj: THREE.Object3D, action: MechPickAction, label: string) {
  obj.traverse((child) => {
    child.userData.mechAction = action;
    child.userData.hoverLabel = label;
  });
}

const WEIGHT_COLORS = [0x38bdf8, 0xf59e0b, 0x22e56b, 0xa855f7, 0xef4444, 0xfbbf24];

interface PulleyAssembly {
  armPivot: THREE.Group;
  cordMesh: THREE.Mesh;
  dropCordMesh: THREE.Mesh;
  weightDiscStack: THREE.Mesh;
  hangerGroup: THREE.Group;
  wheelMat: THREE.MeshStandardMaterial;
}

interface NonConcForceAssembly {
  holder: THREE.Group;
  arrowShaft: THREE.Mesh;
  arrowHead: THREE.Mesh;
  weightDisc: THREE.Mesh;
  cordLine: THREE.Mesh;
}

function updateCylinderBetween(
  mesh: THREE.Mesh,
  pA: THREE.Vector3,
  pB: THREE.Vector3,
  radiusScale = 1,
) {
  const dir = pB.clone().sub(pA);
  const len = dir.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.copy(pA).addScaledVector(dir, 0.5);
  mesh.scale.set(radiusScale, len, radiusScale);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
}

/**
 * Builds and synchronizes the AMRD-01..06 Statics & Equilibrium 3D Rigs:
 * - Force Table & Lami Universal Table (AMRD-01, AMRD-04)
 * - Vertical Polygon Force Board (AMRD-02)
 * - Suspended Non-Concurrent Equilibrium Bar (AMRD-03)
 * - 90-deg Bell Crank Lever with Spring Balance (AMRD-05)
 * - Jib Crane Boom & Tie Apparatus (AMRD-06)
 */
export class MechanicsStaticsRigs {
  readonly forceTableGroup = new THREE.Group();
  readonly forceBoardGroup = new THREE.Group();
  readonly nonConcGroup = new THREE.Group();
  readonly bellCrankGroup = new THREE.Group();
  readonly jibCraneGroup = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];

  // Shared materials
  private readonly steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.72 });
  private readonly darkIronMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.45 });
  private readonly brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.8 });
  private readonly aluminumMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.75 });
  private readonly cordMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  // AMRD-01 / 04 Force Table refs
  private readonly ftRingMesh: THREE.Mesh;
  private readonly ftPulleys: PulleyAssembly[] = [];
  private readonly ftCanvas: HTMLCanvasElement;
  private readonly ftTex: THREE.CanvasTexture;

  // AMRD-02 Vertical Polygon Board refs
  private readonly fbRingMesh: THREE.Mesh;
  private readonly fbPulleys: PulleyAssembly[] = [];
  private readonly fbPaperCanvas: HTMLCanvasElement;
  private readonly fbPaperTex: THREE.CanvasTexture;

  // AMRD-03 Non-concurrent Bar refs
  private readonly ncBeamPivot = new THREE.Group();
  private readonly ncNodes: NonConcForceAssembly[] = [];
  private readonly ncReadoutCanvas: HTMLCanvasElement;
  private readonly ncReadoutTex: THREE.CanvasTexture;

  // AMRD-05 Bell Crank refs
  private readonly bcLeverPivot = new THREE.Group();
  private readonly bcHorizArm: THREE.Mesh;
  private readonly bcVertArm: THREE.Mesh;
  private readonly bcWeightGroups: Array<{ group: THREE.Group; discs: THREE.Mesh }> = [];
  private readonly bcSpringBarrel: THREE.Mesh;
  private readonly bcSpringRod: THREE.Mesh;
  private readonly bcDialCanvas: HTMLCanvasElement;
  private readonly bcDialTex: THREE.CanvasTexture;

  // AMRD-06 Jib Crane refs
  private readonly jibPostMesh: THREE.Mesh;
  private readonly jibBoomMesh: THREE.Mesh;
  private readonly jibTieMesh: THREE.Mesh;
  private readonly jibLoadGroup = new THREE.Group();
  private readonly jibWeightDiscs: THREE.Mesh;
  private readonly jibCableMesh: THREE.Mesh;
  private readonly jibDialCanvas: HTMLCanvasElement;
  private readonly jibDialTex: THREE.CanvasTexture;

  constructor() {
    // ── 1. AMRD-01 / AMRD-04 Circular 360-deg Force Table ─────────────────
    this.forceTableGroup.visible = false;
    // 3-leg cast-iron tripod pedestal
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.35), this.darkIronMat);
      leg.position.set(Math.cos(ang) * 0.52, 0.08, Math.sin(ang) * 0.52);
      leg.rotation.y = -ang + Math.PI / 2;
      this.forceTableGroup.add(leg);
    }
    const ftCol = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.28, 20), this.steelMat);
    ftCol.position.set(0, 0.72, 0);
    this.forceTableGroup.add(ftCol);

    const ftPlatter = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 0.1, 48), this.aluminumMat);
    ftPlatter.position.set(0, 1.36, 0);
    ftPlatter.receiveShadow = true;
    this.forceTableGroup.add(ftPlatter);

    this.ftCanvas = document.createElement('canvas');
    this.ftCanvas.width = 512;
    this.ftCanvas.height = 512;
    this.ftTex = new THREE.CanvasTexture(this.ftCanvas);
    const ftScaleDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.62, 48),
      new THREE.MeshBasicMaterial({ map: this.ftTex }),
    );
    ftScaleDisc.rotation.x = -Math.PI / 2;
    ftScaleDisc.position.set(0, 1.415, 0);
    this.forceTableGroup.add(ftScaleDisc);

    // Central brass equilibrium pin & movable collar ring
    const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 16), this.brassMat);
    centerPin.position.set(0, 1.5, 0);
    this.forceTableGroup.add(centerPin);

    this.ftRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 12, 28), this.brassMat);
    this.ftRingMesh.rotation.x = Math.PI / 2;
    this.ftRingMesh.position.set(0, 1.47, 0);
    this.forceTableGroup.add(this.ftRingMesh);

    for (let i = 0; i < 6; i++) {
      const pGroup = new THREE.Group();
      pGroup.position.set(0, 1.44, 0);
      const wheelMat = new THREE.MeshStandardMaterial({ color: WEIGHT_COLORS[i % WEIGHT_COLORS.length], roughness: 0.35, metalness: 0.65 });
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.14), this.darkIronMat);
      clamp.position.set(1.68, -0.02, 0);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 18), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(1.74, 0.07, 0);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);
      const dropCord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.72, 8), this.cordMat);
      dropCord.position.set(1.83, -0.29, 0);

      const hangerGroup = new THREE.Group();
      hangerGroup.position.set(1.83, -0.72, 0);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 18), this.steelMat);
      const discStack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.25, 18), wheelMat);
      discStack.position.set(0, 0.13, 0);
      hangerGroup.add(pan, discStack);

      tagMechPick(wheel, { kind: 'force-select', index: i }, `Force F${i + 1} Pulley (+2 N test nudge)`);
      tagMechPick(hangerGroup, { kind: 'force-select', index: i }, `Force F${i + 1} Weight Stack`);
      this.interactiveObjects.push(wheel, hangerGroup);

      pGroup.add(clamp, wheel, dropCord, hangerGroup);
      this.forceTableGroup.add(pGroup, cord);
      this.ftPulleys.push({
        armPivot: pGroup,
        cordMesh: cord,
        dropCordMesh: dropCord,
        weightDiscStack: discStack,
        hangerGroup,
        wheelMat,
      });
    }

    // ── 2. AMRD-02 Vertical Polygon Force Board ───────────────────────────
    this.forceBoardGroup.visible = false;
    const fbFootL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 1.3), this.darkIronMat);
    fbFootL.position.set(-1.55, 0.05, 0);
    const fbFootR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 1.3), this.darkIronMat);
    fbFootR.position.set(1.55, 0.05, 0);
    const fbFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.45, 0.14), this.darkIronMat);
    fbFrame.position.set(0, 1.35, -0.1);
    this.forceBoardGroup.add(fbFootL, fbFootR, fbFrame);

    this.fbPaperCanvas = document.createElement('canvas');
    this.fbPaperCanvas.width = 640;
    this.fbPaperCanvas.height = 460;
    this.fbPaperTex = new THREE.CanvasTexture(this.fbPaperCanvas);
    const fbPaper = new THREE.Mesh(
      new THREE.PlaneGeometry(3.15, 2.2),
      new THREE.MeshBasicMaterial({ map: this.fbPaperTex }),
    );
    fbPaper.position.set(0, 1.35, -0.02);
    this.forceBoardGroup.add(fbPaper);

    this.fbRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 10, 24), this.brassMat);
    this.fbRingMesh.position.set(-0.55, 1.45, 0.08);
    this.forceBoardGroup.add(this.fbRingMesh);

    for (let i = 0; i < 6; i++) {
      const wheelMat = new THREE.MeshStandardMaterial({ color: WEIGHT_COLORS[i % WEIGHT_COLORS.length], roughness: 0.35, metalness: 0.65 });
      const pivot = new THREE.Group();
      pivot.position.set(-0.55, 1.45, 0.08);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 16), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      const dropCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.55, 8), this.cordMat);
      const hangerGroup = new THREE.Group();
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.025, 14), this.steelMat);
      const discStack = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 16), wheelMat);
      discStack.position.set(0, 0.11, 0);
      hangerGroup.add(pan, discStack);

      tagMechPick(wheel, { kind: 'force-select', index: i }, `Polygon Pulley F${i + 1}`);
      this.interactiveObjects.push(wheel);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
      pivot.add(wheel, dropCord, hangerGroup);
      this.forceBoardGroup.add(pivot, cord);
      this.fbPulleys.push({
        armPivot: pivot,
        cordMesh: cord,
        dropCordMesh: dropCord,
        weightDiscStack: discStack,
        hangerGroup,
        wheelMat,
      });
    }

    // ── 3. AMRD-03 Non-Concurrent Moment Table / Gantry ──────────────────
    this.nonConcGroup.visible = false;
    const ncBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 1.2), this.darkIronMat);
    ncBase.position.set(0, 0.07, 0);
    const ncPostL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.55, 0.14), this.steelMat);
    ncPostL.position.set(-2.0, 1.38, -0.15);
    const ncPostR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.55, 0.14), this.steelMat);
    ncPostR.position.set(2.0, 1.38, -0.15);
    const ncTopBar = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.12, 0.16), this.darkIronMat);
    ncTopBar.position.set(0, 2.66, -0.15);
    this.nonConcGroup.add(ncBase, ncPostL, ncPostR, ncTopBar);

    this.ncBeamPivot.position.set(0, 1.22, 0.05);
    const rigidBar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.18), this.aluminumMat);
    this.ncBeamPivot.add(rigidBar);
    this.nonConcGroup.add(this.ncBeamPivot);

    for (let i = 0; i < 6; i++) {
      const holder = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: WEIGHT_COLORS[i % WEIGHT_COLORS.length], roughness: 0.35, metalness: 0.5 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.55, 10), mat);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 12), mat);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 16), mat);
      const cordLine = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.4, 8), this.cordMat);
      tagMechPick(disc, { kind: 'force-select', index: i }, `Adjust Force F${i + 1}`);
      this.interactiveObjects.push(disc);
      holder.add(shaft, head, disc, cordLine);
      this.ncBeamPivot.add(holder);
      this.ncNodes.push({ holder, arrowShaft: shaft, arrowHead: head, weightDisc: disc, cordLine });
    }

    this.ncReadoutCanvas = document.createElement('canvas');
    this.ncReadoutCanvas.width = 480;
    this.ncReadoutCanvas.height = 120;
    this.ncReadoutTex = new THREE.CanvasTexture(this.ncReadoutCanvas);
    const ncScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.56),
      new THREE.MeshBasicMaterial({ map: this.ncReadoutTex }),
    );
    ncScreen.position.set(0, 2.28, -0.05);
    this.nonConcGroup.add(ncScreen);

    // ── 4. AMRD-05 90-deg Bell Crank Lever Apparatus ─────────────────────
    this.bellCrankGroup.visible = false;
    const bcBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 1.15), this.darkIronMat);
    bcBase.position.set(0, 0.08, 0);
    const bcTower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.24), this.darkIronMat);
    bcTower.position.set(-0.35, 0.9, -0.12);
    const bcPivotAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.34, 20), this.brassMat);
    bcPivotAxle.rotation.x = Math.PI / 2;
    bcPivotAxle.position.set(-0.35, 1.48, 0.02);

    // Fixed calibration zero-pointer bracket on left pillar
    const zeroTower = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 0.12), this.steelMat);
    zeroTower.position.set(-1.92, 0.8, 0.08);
    const zeroNeedle = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0x22e56b }));
    zeroNeedle.rotation.z = -Math.PI / 2;
    zeroNeedle.position.set(-1.8, 1.48, 0.08);
    this.bellCrankGroup.add(bcBase, bcTower, bcPivotAxle, zeroTower, zeroNeedle);

    // Pivoted Bell Crank L-Arms
    this.bcLeverPivot.position.set(-0.35, 1.48, 0.08);
    this.bcHorizArm = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 0.07), this.aluminumMat);
    this.bcHorizArm.position.set(-0.71, 0, 0);
    this.bcVertArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.15, 0.07), this.aluminumMat);
    this.bcVertArm.position.set(0, 0.56, 0);
    this.bcLeverPivot.add(this.bcHorizArm, this.bcVertArm);

    for (let i = 0; i < 4; i++) {
      const wg = new THREE.Group();
      const hookRod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.45, 8), this.steelMat);
      hookRod.position.set(0, -0.22, 0);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 16), this.brassMat);
      pan.position.set(0, -0.45, 0);
      const discs = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.095, 0.22, 16),
        new THREE.MeshStandardMaterial({ color: WEIGHT_COLORS[i], roughness: 0.35, metalness: 0.65 }),
      );
      discs.position.set(0, -0.34, 0);
      wg.add(hookRod, pan, discs);
      this.bcLeverPivot.add(wg);
      this.bcWeightGroups.push({ group: wg, discs });
    }
    this.bellCrankGroup.add(this.bcLeverPivot);

    // Right Spring-Balance Column & Thumbscrew Tensioner
    const spPillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.55, 0.24), this.darkIronMat);
    spPillar.position.set(1.45, 1.38, -0.05);
    this.bcSpringBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.72, 18), this.brassMat);
    this.bcSpringBarrel.rotation.z = Math.PI / 2;
    this.bcSpringBarrel.position.set(0.9, 2.38, 0.08);
    this.bcSpringRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 10), this.cordMat);
    const thumbScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 16), this.brassMat);
    thumbScrew.rotation.z = Math.PI / 2;
    thumbScrew.position.set(1.62, 2.38, 0.08);
    tagMechPick(thumbScrew, { kind: 'bell-tension-nudge', deltaN: 2.0 }, 'Click Spring Thumbscrew (+2 N Tension)');
    this.interactiveObjects.push(thumbScrew);

    this.bcDialCanvas = document.createElement('canvas');
    this.bcDialCanvas.width = 360;
    this.bcDialCanvas.height = 128;
    this.bcDialTex = new THREE.CanvasTexture(this.bcDialCanvas);
    const bcDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.42),
      new THREE.MeshBasicMaterial({ map: this.bcDialTex }),
    );
    bcDisplay.position.set(0.95, 1.65, 0.09);
    this.bellCrankGroup.add(spPillar, this.bcSpringBarrel, this.bcSpringRod, thumbScrew, bcDisplay);

    // ── 5. AMRD-06 Jib Crane Boom & Tie Rig ──────────────────────────────
    this.jibCraneGroup.visible = false;
    const jibBase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 1.35), this.darkIronMat);
    jibBase.position.set(0, 0.08, 0);
    this.jibPostMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 2.0, 18), this.darkIronMat);
    this.jibPostMesh.position.set(-1.35, 1.15, 0);

    this.jibBoomMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 1, 16), this.aluminumMat);
    this.jibTieMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 12), this.brassMat);
    this.jibCableMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.65, 8), this.cordMat);

    const jibPan = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 20), this.steelMat);
    this.jibWeightDiscs = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.35, 20),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.7 }),
    );
    this.jibWeightDiscs.position.set(0, 0.18, 0);
    this.jibLoadGroup.add(jibPan, this.jibWeightDiscs);
    tagMechPick(this.jibLoadGroup, { kind: 'jib-load-cycle' }, 'Click Jib Crane Load to Cycle Hanging Weights');
    tagMechPick(this.jibTieMesh, { kind: 'jib-tie-nudge', deltaM: 0.1 }, 'Click Tie Rod to Step Tie Length +0.1 m');
    this.interactiveObjects.push(this.jibLoadGroup, this.jibTieMesh);

    this.jibDialCanvas = document.createElement('canvas');
    this.jibDialCanvas.width = 400;
    this.jibDialCanvas.height = 140;
    this.jibDialTex = new THREE.CanvasTexture(this.jibDialCanvas);
    const jibReadout = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.54),
      new THREE.MeshBasicMaterial({ map: this.jibDialTex }),
    );
    jibReadout.position.set(1.15, 0.54, 0.48);
    this.jibCraneGroup.add(
      jibBase,
      this.jibPostMesh,
      this.jibBoomMesh,
      this.jibTieMesh,
      this.jibCableMesh,
      this.jibLoadGroup,
      jibReadout,
    );
  }

  private drawDial(
    canvas: HTMLCanvasElement,
    tex: THREE.CanvasTexture,
    line1: string,
    line2: string,
    line3: string,
    accent = '#3fe4ff',
  ) {
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 17px "IBM Plex Mono", monospace';
    ctx.fillText(line1, 14, 30, w - 28);
    ctx.fillStyle = accent;
    ctx.font = '700 26px "IBM Plex Mono", monospace';
    ctx.fillText(line2, 14, 72, w - 28);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText(line3, 14, 112, w - 28);
    tex.needsUpdate = true;
  }

  syncForceTable(cfg: MechForceRigConfig) {
    const isLami = cfg.variant === 'lami';
    const sys = solveCoplanarSystem(cfg.forces);
    const lami = isLami && cfg.forces.length === 3
      ? solveLamiTheorem({ forces: [cfg.forces[0], cfg.forces[1], cfg.forces[2]] })
      : null;

    // Redraw 360-deg dial plate
    const ctx = this.ftCanvas.getContext('2d')!;
    const cx = 256;
    const cy = 256;
    ctx.clearRect(0, 0, 512, 512);
    ctx.fillStyle = '#d4d8de';
    ctx.beginPath();
    ctx.arc(cx, cy, 254, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    for (let deg = 0; deg < 360; deg += 10) {
      const r = (deg * Math.PI) / 180;
      const major = deg % 30 === 0;
      const rIn = major ? 205 : 226;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(r) * rIn, cy - Math.sin(r) * rIn);
      ctx.lineTo(cx + Math.cos(r) * 246, cy - Math.sin(r) * 246);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 17px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${deg}°`, cx + Math.cos(r) * 180, cy - Math.sin(r) * 180);
      }
    }
    ctx.fillStyle = sys.centerPinContact ? '#ef4444' : '#15803d';
    ctx.font = 'bold 18px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      isLami
        ? lami?.isBalanced
          ? 'LAMI BALANCED'
          : 'LAMI IMBALANCE'
        : sys.inEquilibrium
          ? 'EQUILIBRIUM'
          : `R = ${sys.resultantN.toFixed(2)} N`,
      cx,
      cy + 70,
    );
    this.ftTex.needsUpdate = true;

    // Deflect center brass ring proportionally to net resultant (touching pin when unbalanced)
    const offset = sys.inEquilibrium ? 0 : Math.min(0.095, 0.02 + sys.resultantN * 0.015);
    const angRad = (sys.resultantAngleDeg * Math.PI) / 180;
    const ringX = Math.cos(angRad) * offset;
    const ringZ = -Math.sin(angRad) * offset;
    this.ftRingMesh.position.set(ringX, 1.47, ringZ);

    const ringWorld = new THREE.Vector3(ringX, 1.48, ringZ);
    for (let i = 0; i < this.ftPulleys.length; i++) {
      const p = this.ftPulleys[i];
      const f = cfg.forces[i];
      p.armPivot.visible = Boolean(f);
      p.cordMesh.visible = Boolean(f);
      if (!f) continue;

      const rad = (f.angleDeg * Math.PI) / 180;
      p.armPivot.rotation.y = rad;
      const wheelTop = new THREE.Vector3(Math.cos(rad) * 1.72, 1.52, -Math.sin(rad) * 1.72);
      updateCylinderBetween(p.cordMesh, ringWorld, wheelTop);
      const stackScale = Math.max(0.2, Math.min(2.2, f.magnitudeN / 12));
      p.weightDiscStack.scale.set(1, stackScale, 1);
      p.weightDiscStack.position.y = 0.125 * stackScale + 0.015;
    }
  }

  syncForceBoard(cfg: MechForceRigConfig) {
    const sys = solveCoplanarSystem(cfg.forces);
    const ctx = this.fbPaperCanvas.getContext('2d')!;
    const w = this.fbPaperCanvas.width;
    const h = this.fbPaperCanvas.height;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Subtle millimeter grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let gx = 20; gx < w; gx += 25) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
    }
    for (let gy = 20; gy < h; gy += 25) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }

    // Plot live Tip-to-Tail Vector Polygon on right sheet area
    const originX = 435;
    const originY = 265;
    const scalePx = 11.5;
    const pts = sys.polygonVertices.map((v) => ({
      px: originX + v.xN * scalePx,
      py: originY - v.yN * scalePx,
    }));
    ctx.font = 'bold 16px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#0f172a';
    ctx.fillText('LIVE TIP-TO-TAIL POLYGON', 330, 34);
    for (let i = 0; i < pts.length - 1; i++) {
      ctx.strokeStyle = ['#0284c7', '#d97706', '#16a34a', '#9333ea', '#dc2626'][i % 5];
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(pts[i].px, pts[i].py);
      ctx.lineTo(pts[i + 1].px, pts[i + 1].py);
      ctx.stroke();
    }
    if (sys.closureGapN > 0.05 && pts.length >= 2) {
      const end = pts[pts.length - 1];
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(pts[0].px, pts[0].py);
      ctx.lineTo(end.px, end.py);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = sys.inEquilibrium ? '#15803d' : '#b91c1c';
    ctx.fillText(
      sys.inEquilibrium ? 'CLOSED (Gap = 0.00 N)' : `OPEN GAP = ${sys.closureGapN.toFixed(2)} N`,
      330,
      432,
    );
    this.fbPaperTex.needsUpdate = true;

    const ringPos = new THREE.Vector3(-0.55, 1.45, 0.08);
    if (!sys.inEquilibrium) {
      const ang = (sys.resultantAngleDeg * Math.PI) / 180;
      const d = Math.min(0.14, sys.resultantN * 0.015);
      ringPos.x += Math.cos(ang) * d;
      ringPos.y += Math.sin(ang) * d;
    }
    this.fbRingMesh.position.copy(ringPos);

    for (let i = 0; i < this.fbPulleys.length; i++) {
      const p = this.fbPulleys[i];
      const f = cfg.forces[i];
      p.armPivot.visible = Boolean(f);
      p.cordMesh.visible = Boolean(f);
      if (!f) continue;

      const rad = (f.angleDeg * Math.PI) / 180;
      const wheelLocal = new THREE.Vector3(Math.cos(rad) * 0.92, Math.sin(rad) * 0.85, 0);
      p.armPivot.position.set(-0.55, 1.45, 0.08);
      const wheelMesh = p.armPivot.children[0] as THREE.Mesh;
      wheelMesh.position.copy(wheelLocal);
      p.dropCordMesh.position.set(wheelLocal.x, wheelLocal.y - 0.3, 0);
      p.hangerGroup.position.set(wheelLocal.x, wheelLocal.y - 0.62, 0);
      const stackScale = Math.max(0.2, Math.min(2.0, f.magnitudeN / 10));
      p.weightDiscStack.scale.set(1, stackScale, 1);
      p.weightDiscStack.position.y = 0.11 * stackScale + 0.012;

      const wheelWorld = wheelLocal.clone().add(new THREE.Vector3(-0.55, 1.45, 0.08));
      updateCylinderBetween(p.cordMesh, ringPos, wheelWorld);
    }
  }

  syncNonConcurrent(cfg: MechForceRigConfig) {
    const sys = solveCoplanarSystem(cfg.forces);
    // Tilt rigid bar slightly when moment imbalance exists
    const tiltRad = sys.inEquilibrium
      ? 0
      : Math.max(-0.24, Math.min(0.24, sys.sumMomentOriginNm * 0.04));
    this.ncBeamPivot.rotation.z = tiltRad;

    for (let i = 0; i < this.ncNodes.length; i++) {
      const n = this.ncNodes[i];
      const f = cfg.forces[i];
      n.holder.visible = Boolean(f);
      if (!f) continue;

      const localX = ((f.xM / Math.max(0.5, cfg.barLengthM)) - 0.5) * 3.1;
      const localY = f.yM * 1.4;
      n.holder.position.set(localX, localY, 0);

      const dirRad = (f.angleDeg * Math.PI) / 180;
      const dir = new THREE.Vector3(Math.cos(dirRad), Math.sin(dirRad), 0);
      const len = Math.max(0.25, Math.min(0.9, f.magnitudeN / 28));
      const pStart = new THREE.Vector3(0, 0, 0);
      const pEnd = dir.clone().multiplyScalar(len);
      updateCylinderBetween(n.arrowShaft, pStart, pEnd);
      n.arrowHead.position.copy(pEnd);
      n.arrowHead.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

      n.weightDisc.visible = Math.sin(dirRad) < -0.5;
      n.weightDisc.position.set(0, -0.45, 0);
      n.weightDisc.scale.set(1, Math.max(0.3, Math.min(1.8, f.magnitudeN / 18)), 1);
      n.cordLine.visible = n.weightDisc.visible || Math.sin(dirRad) > 0.5;
      n.cordLine.position.set(0, Math.sin(dirRad) > 0 ? 0.55 : -0.22, 0);
    }

    this.drawDial(
      this.ncReadoutCanvas,
      this.ncReadoutTex,
      'NON-CONCURRENT EQUILIBRIUM',
      `ΣFx=${sys.sumFxN.toFixed(2)}N  ΣFy=${sys.sumFyN.toFixed(2)}N  ΣM=${sys.sumMomentOriginNm.toFixed(2)}N·m`,
      sys.inEquilibrium ? 'BAR LEVEL (BALANCED)' : `Net Resultant = ${sys.resultantN.toFixed(2)} N @ ${sys.resultantAngleDeg.toFixed(1)}°`,
      sys.inEquilibrium ? '#22e56b' : '#f59e0b',
    );
  }

  syncBellCrank(cfg: MechBellCrankConfig) {
    const res = solveBellCrankLever({
      loads: cfg.loads,
      springArmLengthM: cfg.springArmLengthM,
      springTensionN: cfg.springTensionN,
      leverAngleDeg: cfg.leverAngleDeg,
    });

    this.bcLeverPivot.rotation.z = -(res.tiltDeg * Math.PI) / 180;
    // Rotate vertical arm slightly if crank angle deviates from 90 deg
    const deltaAngle = ((cfg.leverAngleDeg - 90) * Math.PI) / 180;
    this.bcVertArm.rotation.z = -deltaAngle;
    this.bcVertArm.position.set(Math.sin(deltaAngle) * 0.55, Math.cos(deltaAngle) * 0.55, 0);

    for (let i = 0; i < this.bcWeightGroups.length; i++) {
      const wg = this.bcWeightGroups[i];
      const item = cfg.loads[i];
      wg.group.visible = Boolean(item);
      if (!item) continue;
      wg.group.position.set(-Math.max(0.15, Math.min(1.32, item.distanceM * 3.4)), 0, 0);
      const s = Math.max(0.25, Math.min(2.0, item.weightN / 15));
      wg.discs.scale.set(1, s, 1);
      wg.discs.position.y = -0.45 + 0.11 * s;
    }

    // Spring rod connecting vertical arm hook to horizontal spring balance barrel
    const pivotWorld = new THREE.Vector3(-0.35, 1.48, 0.08);
    const armLenScene = 0.85 + (cfg.springArmLengthM - 0.2) * 1.4;
    const armHookWorld = pivotWorld.clone().add(
      new THREE.Vector3(
        Math.sin(deltaAngle + (res.tiltDeg * Math.PI) / 180) * armLenScene,
        Math.cos(deltaAngle + (res.tiltDeg * Math.PI) / 180) * armLenScene,
        0,
      ),
    );
    const barrelTip = new THREE.Vector3(0.55, 2.38, 0.08);
    updateCylinderBetween(this.bcSpringRod, armHookWorld, barrelTip);

    this.drawDial(
      this.bcDialCanvas,
      this.bcDialTex,
      'BELL CRANK SPRING SCALE',
      `T = ${cfg.springTensionN.toFixed(1)} N  (Req ${res.requiredSpringTensionN.toFixed(1)} N)`,
      res.isBalanced ? 'POINTER ZEROED (BALANCED)' : `Tilt ${res.tiltDeg.toFixed(1)}° · Err ${res.percentError.toFixed(1)}%`,
      res.isBalanced ? '#22e56b' : '#f59e0b',
    );
  }

  syncJibCrane(cfg: MechJibCraneConfig) {
    const res = solveJibCrane(cfg);
    const scale = 1.15;
    const ox = -1.35;
    const oy = 0.22;

    const postTopY = oy + cfg.postHeightM * scale;
    const pO = new THREE.Vector3(ox, oy, 0);
    const pA = new THREE.Vector3(ox, postTopY, 0);
    updateCylinderBetween(this.jibPostMesh, pO, pA);

    if (res.valid) {
      const pB = new THREE.Vector3(ox + res.apexXM * scale, oy + res.apexYM * scale, 0);
      updateCylinderBetween(this.jibBoomMesh, pO, pB);
      updateCylinderBetween(this.jibTieMesh, pA, pB);

      const loadDropY = Math.min(pB.y - 0.05, Math.max(0.18, pB.y - 0.65));
      const pWeight = new THREE.Vector3(pB.x, loadDropY, 0);
      updateCylinderBetween(this.jibCableMesh, pB, pWeight);
      this.jibLoadGroup.visible = true;
      this.jibLoadGroup.position.set(pB.x, loadDropY - 0.2, 0);
      const ws = Math.max(0.3, Math.min(2.0, cfg.loadN / 40));
      this.jibWeightDiscs.scale.set(1, ws, 1);
      this.jibWeightDiscs.position.y = 0.175 * ws + 0.02;

      this.drawDial(
        this.jibDialCanvas,
        this.jibDialTex,
        `JIB CRANE  W = ${cfg.loadN.toFixed(0)} N`,
        `Boom C = ${res.jibCompressionN.toFixed(1)} N  |  Tie T = ${res.tieTensionN.toFixed(1)} N`,
        `θ_jib=${res.jibAngleFromHorizDeg.toFixed(1)}°  θ_tie=${res.tieAngleFromHorizDeg.toFixed(1)}°`,
        '#22e56b',
      );
    } else {
      this.jibBoomMesh.visible = false;
      this.jibTieMesh.visible = false;
      this.jibLoadGroup.visible = false;
      this.jibCableMesh.visible = false;
      this.drawDial(
        this.jibDialCanvas,
        this.jibDialTex,
        'JIB CRANE TRIANGLE INVALID',
        'Adjust L_tie / L_jib / H_post',
        res.reason ?? 'Triangle inequality violated',
        '#ef4444',
      );
    }
  }
}
