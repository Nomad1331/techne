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
  | { kind: 'force-pulley-drag'; index: number; variant: 'table' | 'board' }
  | { kind: 'nonconc-drag'; index: number }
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
  wheelMesh: THREE.Mesh;
  bracketMesh?: THREE.Mesh;
  wheelMat: THREE.MeshStandardMaterial;
}

interface NonConcForceAssembly {
  holder: THREE.Group;
  collarMesh: THREE.Mesh;
  mastStrut: THREE.Mesh;
  arrowShaft: THREE.Mesh;
  arrowHead: THREE.Mesh;
  weightDisc: THREE.Mesh;
  hangerPan: THREE.Mesh;
  cordLine: THREE.Mesh;
  springCoil: THREE.Mesh;
}

function makeBoardAxisText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = 'left') {
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function drawCanvasArrowHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  size = 9,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const ang = Math.atan2(dy, dx);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(ang - 0.42), y2 - size * Math.sin(ang - 0.42));
  ctx.lineTo(x2 - size * Math.cos(ang + 0.42), y2 - size * Math.sin(ang + 0.42));
  ctx.closePath();
  ctx.fill();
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
  private readonly ncRulerCanvas: HTMLCanvasElement;
  private readonly ncRulerTex: THREE.CanvasTexture;

  // AMRD-05 Bell Crank refs
  private readonly bcLeverPivot = new THREE.Group();
  private readonly bcHorizArm: THREE.Mesh;
  private readonly bcVertArm: THREE.Mesh;
  private readonly bcBubbleMesh: THREE.Mesh;
  private readonly bcVertCollar: THREE.Mesh;
  private readonly bcWeightGroups: Array<{ group: THREE.Group; discs: THREE.Mesh; pan: THREE.Mesh; rod: THREE.Mesh }> = [];
  private readonly bcSpringCarriage = new THREE.Group();
  private readonly bcSpringBarrel: THREE.Mesh;
  private readonly bcSpringPlunger: THREE.Mesh;
  private readonly bcSpringScaleTex: THREE.CanvasTexture;
  private readonly bcThumbScrew: THREE.Mesh;
  private readonly bcSpringRod: THREE.Mesh;
  private readonly bcDialCanvas: HTMLCanvasElement;
  private readonly bcDialTex: THREE.CanvasTexture;

  // AMRD-06 Jib Crane refs
  private readonly jibPedestalMesh: THREE.Mesh;
  private readonly jibPostMesh: THREE.Mesh;
  private readonly jibBoomMesh: THREE.Mesh;
  private readonly jibTieMesh: THREE.Mesh;
  private readonly jibBoomDyn: THREE.Group;
  private readonly jibTieDyn: THREE.Group;
  private readonly jibPinA: THREE.Mesh;
  private readonly jibPinB: THREE.Mesh;
  private readonly jibLoadGroup = new THREE.Group();
  private readonly jibWeightDiscs: THREE.Mesh;
  private readonly jibCableMesh: THREE.Mesh;
  private readonly jibDialCanvas: HTMLCanvasElement;
  private readonly jibDialTex: THREE.CanvasTexture;

  constructor() {
    // ── 1. AMRD-01 / AMRD-04 Circular 360-deg Force Table ─────────────────
    this.forceTableGroup.visible = false;
    // 3-leg cast-iron tripod pedestal seated flush on ESD mat (y = 0.01)
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.35), this.darkIronMat);
      leg.position.set(Math.cos(ang) * 0.52, 0.07, Math.sin(ang) * 0.52);
      leg.rotation.y = -ang + Math.PI / 2;
      this.forceTableGroup.add(leg);
    }
    const ftCol = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.24, 20), this.steelMat);
    ftCol.position.set(0, 0.69, 0);
    this.forceTableGroup.add(ftCol);

    const ftPlatter = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 0.1, 48), this.aluminumMat);
    ftPlatter.position.set(0, 1.36, 0);
    ftPlatter.receiveShadow = true;
    this.forceTableGroup.add(ftPlatter);

    this.ftCanvas = document.createElement('canvas');
    this.ftCanvas.width = 1024;
    this.ftCanvas.height = 1024;
    this.ftTex = new THREE.CanvasTexture(this.ftCanvas);
    this.ftTex.colorSpace = THREE.SRGBColorSpace;
    this.ftTex.anisotropy = 4;
    const ftScaleDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.62, 64),
      new THREE.MeshBasicMaterial({ map: this.ftTex }),
    );
    ftScaleDisc.rotation.x = -Math.PI / 2;
    ftScaleDisc.position.set(0, 1.415, 0);
    this.forceTableGroup.add(ftScaleDisc);

    // Central brass equilibrium pin & movable collar ring (inner hole 0.108, pin radius 0.035 -> 0.073 clearance)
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
      // Open-jaw C-clamp wrapping platter rim (r=1.65, y_local=-0.13..-0.03) + vertical yoke
      const clampGroup = new THREE.Group();
      const topJaw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.14), this.darkIronMat);
      topJaw.position.set(1.64, -0.015, 0);
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.14), this.darkIronMat);
      spine.position.set(1.70, -0.08, 0);
      const botJaw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.14), this.darkIronMat);
      botJaw.position.set(1.64, -0.145, 0);
      const yokeArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.08), this.steelMat);
      yokeArm.position.set(1.73, -0.02, 0);
      const thumbBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 12), this.brassMat);
      thumbBolt.position.set(1.62, -0.18, 0);
      clampGroup.add(topJaw, spine, botJaw, yokeArm, thumbBolt);

      // Grooved pulley centered at r=1.75, y_local=-0.04 (y_world=1.40) -> top groove y_world=1.47 matches ring height
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.036, 20), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(1.75, -0.04, 0);
      const axlePin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 10), this.brassMat);
      axlePin.rotation.x = Math.PI / 2;
      axlePin.position.set(1.75, -0.04, 0);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);
      const dropCord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 8), this.cordMat);
      dropCord.position.set(1.82, -0.32, 0);

      const hangerGroup = new THREE.Group();
      hangerGroup.position.set(1.82, -0.78, 0);
      const hookRod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.19, 8), this.steelMat);
      hookRod.position.set(0, 0.095, 0);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.025, 18), this.steelMat);
      const discStack = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.14, 18), wheelMat);
      discStack.position.set(0, 0.08, 0);
      hangerGroup.add(hookRod, pan, discStack);

      tagMechPick(clampGroup, { kind: 'force-pulley-drag', index: i, variant: 'table' }, `Drag Pulley F${i + 1} around 360° Rim`);
      tagMechPick(wheel, { kind: 'force-pulley-drag', index: i, variant: 'table' }, `Drag Pulley F${i + 1} around 360° Rim`);
      tagMechPick(hangerGroup, { kind: 'force-select', index: i }, `Force F${i + 1} Weight Stack (+2 N nudge)`);
      this.interactiveObjects.push(clampGroup, wheel, hangerGroup);

      pGroup.add(clampGroup, wheel, axlePin, dropCord, hangerGroup);
      this.forceTableGroup.add(pGroup, cord);
      this.ftPulleys.push({
        armPivot: pGroup,
        cordMesh: cord,
        dropCordMesh: dropCord,
        weightDiscStack: discStack,
        hangerGroup,
        wheelMesh: wheel,
        wheelMat,
      });
    }

    // ── 2. AMRD-02 Vertical Polygon Force Board ───────────────────────────
    this.forceBoardGroup.visible = false;
    const fbFootL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 1.3), this.darkIronMat);
    fbFootL.position.set(-1.55, 0.07, 0);
    const fbFootR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 1.3), this.darkIronMat);
    fbFootR.position.set(1.55, 0.07, 0);
    const fbStanchionL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.14), this.steelMat);
    fbStanchionL.position.set(-1.55, 0.22, -0.1);
    const fbStanchionR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.14), this.steelMat);
    fbStanchionR.position.set(1.55, 0.22, -0.1);
    const fbFrame = new THREE.Mesh(new THREE.BoxGeometry(3.45, 2.55, 0.14), this.darkIronMat);
    fbFrame.position.set(0, 1.48, -0.1);
    this.forceBoardGroup.add(fbFootL, fbFootR, fbStanchionL, fbStanchionR, fbFrame);

    this.fbPaperCanvas = document.createElement('canvas');
    this.fbPaperCanvas.width = 680;
    this.fbPaperCanvas.height = 490;
    this.fbPaperTex = new THREE.CanvasTexture(this.fbPaperCanvas);
    this.fbPaperTex.colorSpace = THREE.SRGBColorSpace;
    this.fbPaperTex.anisotropy = 4;
    const fbPaper = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.3),
      new THREE.MeshBasicMaterial({ map: this.fbPaperTex }),
    );
    fbPaper.position.set(0, 1.48, -0.02);
    this.forceBoardGroup.add(fbPaper);

    // Center brass reference pin behind movable ring
    const fbPin = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.16, 14), this.brassMat);
    fbPin.rotation.x = Math.PI / 2;
    fbPin.position.set(-0.74, 1.54, 0.05);
    this.forceBoardGroup.add(fbPin);

    this.fbRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 10, 24), this.brassMat);
    this.fbRingMesh.position.set(-0.74, 1.54, 0.08);
    this.forceBoardGroup.add(this.fbRingMesh);

    for (let i = 0; i < 6; i++) {
      const wheelMat = new THREE.MeshStandardMaterial({ color: WEIGHT_COLORS[i % WEIGHT_COLORS.length], roughness: 0.35, metalness: 0.65 });
      const pivot = new THREE.Group();
      pivot.position.set(-0.74, 1.54, 0.08);
      const bracketMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 10), this.steelMat);
      bracketMesh.rotation.x = Math.PI / 2;
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.036, 18), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      const dropCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
      const hangerGroup = new THREE.Group();
      const hookRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 8), this.steelMat);
      hookRod.position.set(0, 0.07, 0);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.022, 14), this.steelMat);
      const discStack = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 16), wheelMat);
      discStack.position.set(0, 0.07, 0);
      hangerGroup.add(hookRod, pan, discStack);

      tagMechPick(wheel, { kind: 'force-pulley-drag', index: i, variant: 'board' }, `Drag Polygon Pulley F${i + 1}`);
      tagMechPick(hangerGroup, { kind: 'force-select', index: i }, `Polygon Mass F${i + 1} (+2 N nudge)`);
      this.interactiveObjects.push(wheel, hangerGroup);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
      pivot.add(wheel, bracketMesh, dropCord, hangerGroup);
      this.forceBoardGroup.add(pivot, cord);
      this.fbPulleys.push({
        armPivot: pivot,
        cordMesh: cord,
        dropCordMesh: dropCord,
        weightDiscStack: discStack,
        hangerGroup,
        wheelMesh: wheel,
        bracketMesh,
        wheelMat,
      });
    }

    // ── 3. AMRD-03 Non-Concurrent Moment Table / Gantry ──────────────────
    this.nonConcGroup.visible = false;
    const ncBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 1.2), this.darkIronMat);
    ncBase.position.set(0, 0.08, 0);
    const ncPostL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.55, 0.14), this.steelMat);
    ncPostL.position.set(-2.0, 1.425, -0.15);
    const ncPostR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.55, 0.14), this.steelMat);
    ncPostR.position.set(2.0, 1.425, -0.15);
    const ncTopBar = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.12, 0.16), this.darkIronMat);
    ncTopBar.position.set(0, 2.7, -0.15);
    const ncScreenStrutL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 8), this.steelMat);
    ncScreenStrutL.position.set(-0.7, 2.82, -0.15);
    const ncScreenStrutR = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 8), this.steelMat);
    ncScreenStrutR.position.set(0.7, 2.82, -0.15);
    this.nonConcGroup.add(ncBase, ncPostL, ncPostR, ncTopBar, ncScreenStrutL, ncScreenStrutR);

    this.ncBeamPivot.position.set(0, 1.25, 0.05);
    const rigidBar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.18), this.aluminumMat);
    this.ncRulerCanvas = document.createElement('canvas');
    this.ncRulerCanvas.width = 512;
    this.ncRulerCanvas.height = 64;
    this.ncRulerTex = new THREE.CanvasTexture(this.ncRulerCanvas);
    this.ncRulerTex.colorSpace = THREE.SRGBColorSpace;
    const rCtx = this.ncRulerCanvas.getContext('2d')!;
    rCtx.fillStyle = '#e2e8f0';
    rCtx.fillRect(0, 0, 512, 64);
    rCtx.strokeStyle = '#0f172a';
    rCtx.fillStyle = '#0f172a';
    rCtx.font = 'bold 14px "IBM Plex Mono", monospace';
    rCtx.textAlign = 'center';
    for (let k = 0; k <= 10; k++) {
      const px = 22 + k * ((512 - 44) / 10);
      rCtx.lineWidth = k % 5 === 0 ? 3 : 2;
      rCtx.beginPath();
      rCtx.moveTo(px, 0);
      rCtx.lineTo(px, k % 5 === 0 ? 28 : 18);
      rCtx.stroke();
      if (k % 2 === 0) rCtx.fillText(k === 0 ? 'O(0)' : `${(k / 10).toFixed(1)}m`, px, 50);
    }
    this.ncRulerTex.needsUpdate = true;
    const ncRulerFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.38, 0.135),
      new THREE.MeshBasicMaterial({ map: this.ncRulerTex }),
    );
    ncRulerFace.position.set(0, 0, 0.092);
    this.ncBeamPivot.add(rigidBar, ncRulerFace);
    this.nonConcGroup.add(this.ncBeamPivot);

    for (let i = 0; i < 6; i++) {
      const holder = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: WEIGHT_COLORS[i % WEIGHT_COLORS.length], roughness: 0.35, metalness: 0.5 });
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.21), this.darkIronMat);
      const mastStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 8), this.steelMat);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 10), mat);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 12), mat);
      const hangerPan = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.025, 16), this.steelMat);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 16), mat);
      const cordLine = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);
      const springCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 12), this.brassMat);
      tagMechPick(collar, { kind: 'nonconc-drag', index: i }, `Drag F${i + 1} along Beam (or click discs to cycle)`);
      tagMechPick(disc, { kind: 'force-select', index: i }, `Adjust Force F${i + 1} Magnitude`);
      tagMechPick(shaft, { kind: 'nonconc-drag', index: i }, `Drag Force F${i + 1} Position`);
      this.interactiveObjects.push(collar, disc, shaft);
      holder.add(collar, mastStrut, shaft, head, hangerPan, disc, cordLine, springCoil);
      this.ncBeamPivot.add(holder);
      this.ncNodes.push({
        holder,
        collarMesh: collar,
        mastStrut,
        arrowShaft: shaft,
        arrowHead: head,
        weightDisc: disc,
        hangerPan,
        cordLine,
        springCoil,
      });
    }

    this.ncReadoutCanvas = document.createElement('canvas');
    this.ncReadoutCanvas.width = 620;
    this.ncReadoutCanvas.height = 140;
    this.ncReadoutTex = new THREE.CanvasTexture(this.ncReadoutCanvas);
    this.ncReadoutTex.colorSpace = THREE.SRGBColorSpace;
    const ncScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 0.56),
      new THREE.MeshBasicMaterial({ map: this.ncReadoutTex }),
    );
    ncScreen.position.set(0, 3.15, -0.12);
    this.nonConcGroup.add(ncScreen);

    // ── 4. AMRD-05 90-deg Bell Crank Lever Apparatus ─────────────────────
    this.bellCrankGroup.visible = false;
    const bcBase = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.16, 1.15), this.darkIronMat);
    bcBase.position.set(-0.25, 0.09, 0);
    const bcTower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.24), this.darkIronMat);
    bcTower.position.set(-0.35, 0.945, -0.12);
    const bcPivotAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.34, 20), this.brassMat);
    bcPivotAxle.rotation.x = Math.PI / 2;
    bcPivotAxle.position.set(-0.35, 1.50, 0.02);

    // Protractor arc & ticks at fulcrum pivot
    const bcProtractor = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.29, 28, 1, Math.PI * 0.72, Math.PI * 0.56),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide }),
    );
    bcProtractor.position.set(-0.35, 1.50, -0.01);

    // Fixed calibration zero-pointer bracket seated flush on extended base plate with tip clearance
    const zeroTower = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.38, 0.12), this.steelMat);
    zeroTower.position.set(-1.98, 0.86, 0.08);
    const zeroNeedle = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0x22e56b }));
    zeroNeedle.rotation.z = -Math.PI / 2;
    zeroNeedle.position.set(-1.87, 1.50, 0.08); // cone tip at -1.80, clear of arm tip at -1.77
    this.bellCrankGroup.add(bcBase, bcTower, bcPivotAxle, bcProtractor, zeroTower, zeroNeedle);

    // Pivoted Bell Crank L-Arms with engraved distance notches & spirit bubble vial
    this.bcLeverPivot.position.set(-0.35, 1.50, 0.08);
    this.bcHorizArm = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 0.07), this.aluminumMat);
    this.bcHorizArm.position.set(-0.71, 0, 0);
    for (let k = 1; k <= 4; k++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.025, 0.08), this.darkIronMat);
      notch.position.set(-k * 0.335, 0.048, 0);
      this.bcLeverPivot.add(notch);
    }
    const spiritHousing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.08), this.darkIronMat);
    spiritHousing.position.set(-0.75, 0.07, 0);
    this.bcBubbleMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.024, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x22e56b }),
    );
    this.bcBubbleMesh.position.set(-0.75, 0.072, 0.045);

    this.bcVertArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.45, 0.07), this.aluminumMat);
    this.bcVertArm.position.set(0, 0.725, 0);
    this.bcVertCollar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.12), this.brassMat);
    this.bcLeverPivot.add(this.bcHorizArm, this.bcVertArm, spiritHousing, this.bcBubbleMesh, this.bcVertCollar);

    for (let i = 0; i < 4; i++) {
      const wg = new THREE.Group();
      const hookRod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.45, 8), this.steelMat);
      hookRod.position.set(0, -0.225, 0);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.028, 16), this.brassMat);
      pan.position.set(0, -0.45, 0);
      const discs = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.095, 0.22, 16),
        new THREE.MeshStandardMaterial({ color: WEIGHT_COLORS[i], roughness: 0.35, metalness: 0.65 }),
      );
      discs.position.set(0, -0.34, 0);
      wg.add(hookRod, pan, discs);
      this.bcLeverPivot.add(wg);
      this.bcWeightGroups.push({ group: wg, discs, pan, rod: hookRod });
    }
    this.bellCrankGroup.add(this.bcLeverPivot);

    // Right Spring-Balance Column + Vertically Sliding Carriage (spaced wide enough for 120 deg arm + L2=0.40m)
    const spPillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.05, 0.24), this.darkIronMat);
    spPillar.position.set(1.82, 1.68, -0.05);
    const scaleCanvas = document.createElement('canvas');
    scaleCanvas.width = 256;
    scaleCanvas.height = 64;
    const sCtx = scaleCanvas.getContext('2d')!;
    sCtx.fillStyle = '#d97706';
    sCtx.fillRect(0, 0, 256, 64);
    sCtx.fillStyle = '#0f172a';
    sCtx.strokeStyle = '#0f172a';
    sCtx.lineWidth = 2;
    sCtx.font = 'bold 14px "IBM Plex Mono", monospace';
    for (let n = 0; n <= 50; n += 10) {
      const px = 20 + (n / 50) * 216;
      sCtx.beginPath(); sCtx.moveTo(px, 0); sCtx.lineTo(px, 24); sCtx.stroke();
      sCtx.fillText(`${n}`, px - 8, 46);
    }
    this.bcSpringScaleTex = new THREE.CanvasTexture(scaleCanvas);
    this.bcSpringScaleTex.colorSpace = THREE.SRGBColorSpace;
    const barrelScaleMat = new THREE.MeshStandardMaterial({ map: this.bcSpringScaleTex, roughness: 0.35, metalness: 0.65 });

    this.bcSpringCarriage.position.set(0, 2.38, 0.08);
    const carriageBracket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.26), this.steelMat);
    carriageBracket.position.set(1.82, 0, -0.08);
    this.bcSpringBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.68, 18), barrelScaleMat);
    this.bcSpringBarrel.rotation.z = Math.PI / 2;
    this.bcSpringBarrel.position.set(1.43, 0, 0);
    this.bcSpringPlunger = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.36, 12), this.aluminumMat);
    this.bcSpringPlunger.rotation.z = Math.PI / 2;
    this.bcSpringPlunger.position.set(1.05, 0, 0);
    this.bcThumbScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.14, 16), this.brassMat);
    this.bcThumbScrew.rotation.z = Math.PI / 2;
    this.bcThumbScrew.position.set(1.99, 0, 0);
    tagMechPick(this.bcThumbScrew, { kind: 'bell-tension-nudge', deltaN: 2.0 }, 'Click Spring Thumbscrew (+2 N Tension)');
    this.interactiveObjects.push(this.bcThumbScrew);
    this.bcSpringCarriage.add(carriageBracket, this.bcSpringBarrel, this.bcSpringPlunger, this.bcThumbScrew);

    this.bcSpringRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 10), this.cordMat);

    this.bcDialCanvas = document.createElement('canvas');
    this.bcDialCanvas.width = 480;
    this.bcDialCanvas.height = 140;
    this.bcDialTex = new THREE.CanvasTexture(this.bcDialCanvas);
    this.bcDialTex.colorSpace = THREE.SRGBColorSpace;
    const displayArm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.06), this.steelMat);
    displayArm.position.set(1.56, 1.35, -0.02);
    const bcDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.42),
      new THREE.MeshBasicMaterial({ map: this.bcDialTex }),
    );
    bcDisplay.position.set(1.08, 1.35, 0.05);
    this.bellCrankGroup.add(spPillar, this.bcSpringCarriage, this.bcSpringRod, displayArm, bcDisplay);

    // ── 5. AMRD-06 Jib Crane Boom & Tie Rig ──────────────────────────────
    this.jibCraneGroup.visible = false;
    const jibBase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 1.35), this.darkIronMat);
    jibBase.position.set(0, 0.09, 0);
    this.jibPedestalMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1, 18), this.steelMat);
    this.jibPostMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.0, 18), this.darkIronMat);
    this.jibBoomMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 1.0, 16), this.aluminumMat);
    this.jibTieMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 12), this.brassMat);
    this.jibCableMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.0, 8), this.cordMat);

    // Inline Compression (sky-blue) & Tension (amber) Dynamometer sleeves + clevis pins at O, A, B
    this.jibBoomDyn = new THREE.Group();
    const boomSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.28, 16),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.65 }),
    );
    const boomGaugeRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.012, 8, 18), this.aluminumMat);
    boomGaugeRing.rotation.x = Math.PI / 2;
    this.jibBoomDyn.add(boomSleeve, boomGaugeRing);

    this.jibTieDyn = new THREE.Group();
    const tieSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.26, 16),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.65 }),
    );
    const tieGaugeRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.011, 8, 18), this.aluminumMat);
    tieGaugeRing.rotation.x = Math.PI / 2;
    this.jibTieDyn.add(tieSleeve, tieGaugeRing);

    this.jibPinA = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 14), this.brassMat);
    this.jibPinA.rotation.x = Math.PI / 2;
    this.jibPinB = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 14), this.brassMat);
    this.jibPinB.rotation.x = Math.PI / 2;

    const jibPan = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.036, 20), this.steelMat);
    const jibHookRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.40, 10), this.steelMat);
    jibHookRod.position.set(0, 0.20, 0);
    const jibHookEye = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 8, 14), this.brassMat);
    jibHookEye.position.set(0, 0.40, 0);
    this.jibWeightDiscs = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, 0.32, 20),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.7 }),
    );
    this.jibWeightDiscs.position.set(0, 0.18, 0);
    this.jibLoadGroup.add(jibPan, jibHookRod, jibHookEye, this.jibWeightDiscs);
    tagMechPick(this.jibLoadGroup, { kind: 'jib-load-cycle' }, 'Click Jib Crane Load to Cycle Hanging Weights');
    tagMechPick(this.jibTieMesh, { kind: 'jib-tie-nudge', deltaM: 0.1 }, 'Click Tie Rod to Step Tie Length +0.1 m');
    this.interactiveObjects.push(this.jibLoadGroup, this.jibTieMesh);

    this.jibDialCanvas = document.createElement('canvas');
    this.jibDialCanvas.width = 480;
    this.jibDialCanvas.height = 160;
    this.jibDialTex = new THREE.CanvasTexture(this.jibDialCanvas);
    this.jibDialTex.colorSpace = THREE.SRGBColorSpace;
    const jibReadoutPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.08), this.steelMat);
    jibReadoutPost.position.set(1.22, 0.36, 0.46);
    const jibReadout = new THREE.Mesh(
      new THREE.PlaneGeometry(1.62, 0.56),
      new THREE.MeshBasicMaterial({ map: this.jibDialTex }),
    );
    jibReadout.position.set(1.22, 0.68, 0.505);
    this.jibCraneGroup.add(
      jibBase,
      this.jibPedestalMesh,
      this.jibPostMesh,
      this.jibBoomMesh,
      this.jibTieMesh,
      this.jibBoomDyn,
      this.jibTieDyn,
      this.jibPinA,
      this.jibPinB,
      this.jibCableMesh,
      this.jibLoadGroup,
      jibReadoutPost,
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
    const isBalanced = isLami ? Boolean(lami?.isBalanced) : sys.resultantN <= 0.05;

    // Redraw 1024x1024 360-deg dial plate with 1 / 5 / 10 / 30 deg graduations
    const ctx = this.ftCanvas.getContext('2d')!;
    const cx = 512;
    const cy = 512;
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.fillStyle = '#e2e6ec';
    ctx.beginPath();
    ctx.arc(cx, cy, 506, 0, Math.PI * 2);
    ctx.fill();

    // Orthogonal reference hairlines
    ctx.strokeStyle = 'rgba(51,65,85,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 320, cy); ctx.lineTo(cx + 320, cy);
    ctx.moveTo(cx, cy - 320); ctx.lineTo(cx, cy + 320);
    ctx.stroke();

    for (let deg = 0; deg < 360; deg++) {
      const r = (deg * Math.PI) / 180;
      const major30 = deg % 30 === 0;
      const major10 = deg % 10 === 0;
      const mid5 = deg % 5 === 0;
      const rIn = major30 ? 412 : major10 ? 442 : mid5 ? 462 : 476;
      ctx.strokeStyle = major10 ? '#1e293b' : '#475569';
      ctx.lineWidth = major30 ? 4.5 : major10 ? 2.8 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(r) * rIn, cy - Math.sin(r) * rIn);
      ctx.lineTo(cx + Math.cos(r) * 494, cy - Math.sin(r) * 494);
      ctx.stroke();
      if (major30) {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 30px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${deg}°`, cx + Math.cos(r) * 365, cy - Math.sin(r) * 365);
      }
    }

    const halfPlaneFail = Boolean(isLami && lami && lami.valid && !lami.canEquilibrateFromAngles);
    ctx.fillStyle = !isBalanced || halfPlaneFail ? '#dc2626' : '#15803d';
    ctx.font = 'bold 34px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      isLami
        ? halfPlaneFail
          ? 'HALF-PLANE IMPOSSIBLE'
          : !lami?.valid
            ? 'LAMI INVALID'
            : lami.isBalanced
              ? 'LAMI BALANCED (PIN FREE)'
              : `LAMI R = ${sys.resultantN.toFixed(2)} N`
        : isBalanced
          ? 'EQUILIBRIUM (PIN FREE)'
          : `NET R = ${sys.resultantN.toFixed(2)} N @ ${sys.resultantAngleDeg.toFixed(1)}°`,
      cx,
      cy + 145,
    );
    this.ftTex.needsUpdate = true;

    // Physical pin-contact deflection capped strictly at clearance 0.073 without discontinuous jump
    const offset = isBalanced
      ? 0
      : halfPlaneFail
        ? 0.073
        : Math.min(0.073, 0.015 + Math.max(0, sys.resultantN - 0.05) * 0.02);
    const angRad = (sys.resultantAngleDeg * Math.PI) / 180;
    const ringX = Math.cos(angRad) * offset;
    const ringZ = -Math.sin(angRad) * offset;
    this.ftRingMesh.position.set(ringX, 1.47, ringZ);

    const ringWorld = new THREE.Vector3(ringX, 1.47, ringZ);
    for (let i = 0; i < this.ftPulleys.length; i++) {
      const p = this.ftPulleys[i];
      const f = cfg.forces[i];
      p.armPivot.visible = Boolean(f);
      p.cordMesh.visible = Boolean(f);
      if (!f) continue;

      const rad = (f.angleDeg * Math.PI) / 180;
      p.armPivot.rotation.y = rad;
      // Horizontal cord enters top pulley groove at (r=1.75, y=1.47); vertical drop leaves outer tangent r=1.82
      const wheelTop = new THREE.Vector3(Math.cos(rad) * 1.75, 1.47, -Math.sin(rad) * 1.75);
      updateCylinderBetween(p.cordMesh, ringWorld, wheelTop);

      const hasLoad = f.magnitudeN > 1e-4;
      p.cordMesh.visible = hasLoad;
      p.dropCordMesh.visible = hasLoad;
      p.hangerGroup.visible = hasLoad;
      if (hasLoad) {
        const stackScale = Math.max(0.15, Math.min(1.12, f.magnitudeN / 22));
        p.weightDiscStack.scale.set(1, stackScale, 1);
        p.weightDiscStack.position.y = 0.07 * stackScale + 0.012;
      }
    }
  }

  syncForceBoard(cfg: MechForceRigConfig) {
    const sys = solveCoplanarSystem(cfg.forces);
    const ctx = this.fbPaperCanvas.getContext('2d')!;
    const w = this.fbPaperCanvas.width;
    const h = this.fbPaperCanvas.height;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Millimeter grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let gx = 20; gx < w; gx += 25) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
    }
    for (let gy = 20; gy < h; gy += 25) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }

    // Divider separating left physical pulley ring from right live tip-to-tail polygon plot
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(334, 16); ctx.lineTo(334, h - 16); ctx.stroke();

    // Auto-scaled live Tip-to-Tail Vector Polygon bounded cleanly in [350..655, 58..425]
    const xs = sys.polygonVertices.map((v) => v.xN);
    const ys = sys.polygonVertices.map((v) => v.yN);
    const minX = Math.min(0, ...xs);
    const maxX = Math.max(0, ...xs);
    const minY = Math.min(0, ...ys);
    const maxY = Math.max(0, ...ys);
    const spanX = Math.max(2, maxX - minX);
    const spanY = Math.max(2, maxY - minY);
    const scalePx = Math.min(285 / spanX, 340 / spanY);
    const originX = 358 + (285 - spanX * scalePx) * 0.5 - minX * scalePx;
    const originY = 420 - (340 - spanY * scalePx) * 0.5 + minY * scalePx;

    const pts = sys.polygonVertices.map((v) => ({
      px: originX + v.xN * scalePx,
      py: originY - v.yN * scalePx,
    }));
    ctx.font = 'bold 17px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#0f172a';
    makeBoardAxisText(ctx, 'LIVE TIP-TO-TAIL POLYGON', 352, 34);
    const colors = ['#0284c7', '#d97706', '#16a34a', '#9333ea', '#dc2626', '#db2777'];
    for (let i = 0; i < pts.length - 1; i++) {
      const c = colors[i % colors.length];
      ctx.strokeStyle = c;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(pts[i].px, pts[i].py);
      ctx.lineTo(pts[i + 1].px, pts[i + 1].py);
      ctx.stroke();
      drawCanvasArrowHead(ctx, pts[i].px, pts[i].py, pts[i + 1].px, pts[i + 1].py, c, 9);
    }
    if (sys.closureGapN > 0.05 && pts.length >= 2) {
      const end = pts[pts.length - 1];
      ctx.setLineDash([7, 4]);
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pts[0].px, pts[0].py);
      ctx.lineTo(end.px, end.py);
      ctx.stroke();
      ctx.setLineDash([]);
      drawCanvasArrowHead(ctx, pts[0].px, pts[0].py, end.px, end.py, '#dc2626', 10);
    }
    ctx.fillStyle = sys.inEquilibrium ? '#15803d' : '#b91c1c';
    makeBoardAxisText(
      ctx,
      sys.inEquilibrium ? 'CLOSED (Gap = 0.00 N)' : `OPEN GAP R = ${sys.closureGapN.toFixed(2)} N`,
      352,
      462,
    );
    this.fbPaperTex.needsUpdate = true;

    const ringCenter = new THREE.Vector3(-0.74, 1.54, 0.08);
    const ringPos = ringCenter.clone();
    if (!sys.inEquilibrium) {
      const ang = (sys.resultantAngleDeg * Math.PI) / 180;
      const d = Math.min(0.064, sys.resultantN * 0.015);
      ringPos.x += Math.cos(ang) * d;
      ringPos.y += Math.sin(ang) * d;
    }
    this.fbRingMesh.position.copy(ringPos);

    const rBoard = 0.68;
    const wheelRadius = 0.07;
    for (let i = 0; i < this.fbPulleys.length; i++) {
      const p = this.fbPulleys[i];
      const f = cfg.forces[i];
      p.armPivot.visible = Boolean(f);
      p.cordMesh.visible = Boolean(f);
      if (!f) continue;

      const rad = (f.angleDeg * Math.PI) / 180;
      const dir = new THREE.Vector3(Math.cos(rad), Math.sin(rad), 0);
      const wheelLocal = dir.clone().multiplyScalar(rBoard);
      p.armPivot.position.copy(ringCenter);
      p.wheelMesh.position.copy(wheelLocal);
      if (p.bracketMesh) {
        p.bracketMesh.position.set(wheelLocal.x, wheelLocal.y, -0.05);
      }

      // Gravity drops strictly -Y: keep upper-hemisphere drop (0.12) & lower drop (0.24) compact so angled weights clear lower pulleys & frame edge
      const dropLen = dir.y > 0.25 ? 0.12 : 0.24;
      const sideSign = Math.cos(rad) >= 0 ? 1 : -1;
      const dropX = wheelLocal.x + sideSign * wheelRadius;
      const hangerY = wheelLocal.y - dropLen - 0.14;
      updateCylinderBetween(
        p.dropCordMesh,
        new THREE.Vector3(dropX, wheelLocal.y, 0),
        new THREE.Vector3(dropX, hangerY + 0.14, 0),
      );
      p.hangerGroup.position.set(dropX, hangerY, 0);

      const hasLoad = f.magnitudeN > 1e-4;
      p.dropCordMesh.visible = hasLoad;
      p.hangerGroup.visible = hasLoad;
      p.cordMesh.visible = hasLoad;
      if (hasLoad) {
        const stackScale = Math.max(0.15, Math.min(1.05, f.magnitudeN / 20));
        p.weightDiscStack.scale.set(1, stackScale, 1);
        p.weightDiscStack.position.y = 0.06 * stackScale + 0.011;

        // Radial cord tangents cleanly onto pulley rim rather than center axle
        const wheelWorldCenter = wheelLocal.clone().add(ringCenter);
        const tangentOffset = new THREE.Vector3(-dir.y, dir.x, 0).multiplyScalar(sideSign * wheelRadius);
        updateCylinderBetween(p.cordMesh, ringPos, wheelWorldCenter.clone().add(tangentOffset));
      }
    }
  }

  syncNonConcurrent(cfg: MechForceRigConfig) {
    const sys = solveCoplanarSystem(cfg.forces);
    // Compute tilt torque around bar midpoint so left-heavy imbalance dips the LEFT end realistically
    const halfL = cfg.barLengthM * 0.5;
    const sumMomentCenterNm = cfg.forces.reduce((acc, f) => {
      const r = (f.angleDeg * Math.PI) / 180;
      const fx = f.magnitudeN * Math.cos(r);
      const fy = f.magnitudeN * Math.sin(r);
      return acc + ((f.xM - halfL) * fy - f.yM * fx);
    }, 0);

    const tiltRad = sys.inEquilibrium
      ? 0
      : Math.max(-0.24, Math.min(0.24, sumMomentCenterNm * 0.045));
    const dispX = sys.inEquilibrium ? 0 : Math.max(-0.18, Math.min(0.18, sys.sumFxN * 0.008));
    const dispY = sys.inEquilibrium ? 0 : Math.max(-0.24, Math.min(0.24, sys.sumFyN * 0.008));
    this.ncBeamPivot.position.set(dispX, 1.25 + dispY, 0.05);
    this.ncBeamPivot.rotation.z = tiltRad;

    for (let i = 0; i < this.ncNodes.length; i++) {
      const n = this.ncNodes[i];
      const f = cfg.forces[i];
      n.holder.visible = Boolean(f);
      if (!f) continue;

      const localX = ((f.xM / Math.max(0.5, cfg.barLengthM)) - 0.5) * 3.1;
      const localY = f.yM * 1.2;
      n.holder.position.set(localX, 0, 0);

      const hasMag = f.magnitudeN > 1e-4;
      n.arrowShaft.visible = hasMag;
      n.arrowHead.visible = hasMag;

      // Rigid mast connecting elevated points (e.g. yM != 0) cleanly onto the bar
      if (Math.abs(localY) > 0.02) {
        updateCylinderBetween(n.mastStrut, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, localY, 0));
      } else {
        n.mastStrut.visible = false;
      }

      const dirRad = (f.angleDeg * Math.PI) / 180;
      const dir = new THREE.Vector3(Math.cos(dirRad), Math.sin(dirRad), 0);
      const len = hasMag ? Math.max(0.24, Math.min(0.85, f.magnitudeN / 28)) : 0;
      // Place arrows slightly in front of bar & collar (z = 0.13) so horizontal forces like H2 aren't occluded inside the bar!
      const arrowOrigin = new THREE.Vector3(0, localY, dir.y < -0.5 ? 0.14 : 0.13);
      if (hasMag) {
        const pEnd = arrowOrigin.clone().addScaledVector(dir, len);
        updateCylinderBetween(n.arrowShaft, arrowOrigin, pEnd);
        n.arrowHead.position.copy(pEnd);
        n.arrowHead.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      }

      const isUpwardSpring = hasMag && Math.sin(dirRad) > 0.55;
      const isDownWeight = hasMag && Math.sin(dirRad) < -0.55;

      // Top spring balances bridge cleanly all the way up to gantry ncTopBar bottom (world y = 2.64)
      n.springCoil.visible = isUpwardSpring;
      n.weightDisc.visible = isDownWeight;
      n.hangerPan.visible = isDownWeight;
      n.cordLine.visible = isUpwardSpring || isDownWeight;

      if (isUpwardSpring) {
        const topReachY = Math.max(localY + 0.35, 2.64 - (1.25 + dispY));
        const midY = (localY + topReachY) * 0.5;
        n.springCoil.position.set(0, midY, -0.14);
        const stretch = Math.max(0.5, Math.min(1.6, f.magnitudeN / 20));
        n.springCoil.scale.set(1, stretch, 1);
        updateCylinderBetween(n.cordLine, new THREE.Vector3(0, localY, -0.04), new THREE.Vector3(0, topReachY, -0.14));
      } else if (isDownWeight) {
        const discScale = Math.max(0.2, Math.min(1.5, f.magnitudeN / 20));
        const panY = localY - 0.56;
        updateCylinderBetween(n.cordLine, new THREE.Vector3(0, localY, 0), new THREE.Vector3(0, panY + 0.02, 0));
        n.hangerPan.position.set(0, panY, 0);
        n.weightDisc.scale.set(1, discScale, 1);
        n.weightDisc.position.set(0, panY + 0.012 + 0.08 * discScale, 0);
      }
    }

    this.drawDial(
      this.ncReadoutCanvas,
      this.ncReadoutTex,
      'NON-CONCURRENT EQUILIBRIUM',
      `ΣFx=${sys.sumFxN.toFixed(1)}N · ΣFy=${sys.sumFyN.toFixed(1)}N · ΣM_O=${sys.sumMomentOriginNm.toFixed(2)}N·m`,
      sys.inEquilibrium ? 'BAR LEVEL (BALANCED)' : `Resultant R = ${sys.resultantN.toFixed(2)} N @ ${sys.resultantAngleDeg.toFixed(1)}°`,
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

    const tiltRad = (res.tiltDeg * Math.PI) / 180;
    this.bcLeverPivot.rotation.z = -tiltRad;
    // Rotate vertical arm if lever angle != 90 deg
    const deltaAngle = ((cfg.leverAngleDeg - 90) * Math.PI) / 180;
    this.bcVertArm.rotation.z = -deltaAngle;
    this.bcVertArm.position.set(Math.sin(deltaAngle) * 0.725, Math.cos(deltaAngle) * 0.725, 0);

    // Bubble shifts toward higher end of tilted level
    this.bcBubbleMesh.position.x = -0.75 - Math.max(-0.1, Math.min(0.1, res.tiltDeg * 0.008));

    for (let i = 0; i < this.bcWeightGroups.length; i++) {
      const wg = this.bcWeightGroups[i];
      const item = cfg.loads[i];
      wg.group.visible = Boolean(item);
      if (!item) continue;
      // Scale up to 0.40 m cleanly inside 1.42 m horizontal arm (0.40 * 3.35 = 1.34)
      wg.group.position.set(-Math.max(0.12, Math.min(1.38, item.distanceM * 3.35)), 0, 0);
      // Counter-rotate hangers so slotted masses always hang plumb vertically under gravity!
      wg.group.rotation.z = tiltRad;
      const hasMass = item.weightN > 1e-4;
      wg.discs.visible = hasMass;
      wg.pan.visible = hasMass;
      wg.rod.visible = hasMass;
      if (hasMass) {
        const s = Math.max(0.15, Math.min(1.6, item.weightN / 18));
        wg.discs.scale.set(1, s, 1);
        wg.discs.position.y = -0.45 + 0.11 * s;
      }
    }

    // Spring rod connects rotated hook collar horizontally to carriage-mounted spring plunger
    const pivotWorld = new THREE.Vector3(-0.35, 1.50, 0.08);
    const armLenScene = 0.35 + cfg.springArmLengthM * 2.6;
    const netVertAngle = deltaAngle + tiltRad;
    this.bcVertCollar.position.set(Math.sin(deltaAngle) * armLenScene, Math.cos(deltaAngle) * armLenScene, 0);
    this.bcVertCollar.rotation.z = -deltaAngle;

    const armHookWorld = pivotWorld.clone().add(
      new THREE.Vector3(Math.sin(netVertAngle) * armLenScene, Math.cos(netVertAngle) * armLenScene, 0),
    );
    // Slide spring carriage vertically on pillar to keep spring tension horizontal at hook height
    this.bcSpringCarriage.position.y = armHookWorld.y;
    const plungerExt = Math.max(0, Math.min(0.32, (cfg.springTensionN / 50) * 0.28));
    this.bcSpringPlunger.position.x = 1.09 - plungerExt;
    this.bcThumbScrew.rotation.x = cfg.springTensionN * 0.25;
    const barrelTip = new THREE.Vector3(1.09 - plungerExt - 0.16, armHookWorld.y, 0.08);
    updateCylinderBetween(this.bcSpringRod, armHookWorld, barrelTip);

    this.drawDial(
      this.bcDialCanvas,
      this.bcDialTex,
      'BELL CRANK SPRING SCALE',
      `T=${cfg.springTensionN.toFixed(1)}N · Req=${res.requiredSpringTensionN.toFixed(1)}N`,
      res.isBalanced ? 'POINTER ZEROED (LEVEL)' : `Tilt ${res.tiltDeg.toFixed(1)}° · Err ${res.percentError.toFixed(1)}%`,
      res.isBalanced ? '#22e56b' : '#f59e0b',
    );
  }

  syncJibCrane(cfg: MechJibCraneConfig) {
    const res = solveJibCrane(cfg);
    // Elevate mast pivot / cap scale dynamically so even deeply depressed booms clear the baseplate
    const negApex = res.valid ? Math.max(0, -res.apexYM) : 0;
    const scale = Math.min(1.15, 1.85 / Math.max(0.8, cfg.postHeightM + negApex));
    const ox = -1.35;
    const oy = Math.max(0.24, negApex * scale + 0.72);

    updateCylinderBetween(this.jibPedestalMesh, new THREE.Vector3(ox, 0.17, 0), new THREE.Vector3(ox, oy, 0));

    const postTopY = oy + cfg.postHeightM * scale;
    const pO = new THREE.Vector3(ox, oy, 0);
    const pA = new THREE.Vector3(ox, postTopY, 0);
    updateCylinderBetween(this.jibPostMesh, pO, pA);
    this.jibPinA.position.copy(pA);

    if (res.valid) {
      const pB = new THREE.Vector3(ox + res.apexXM * scale, oy + res.apexYM * scale, 0);
      updateCylinderBetween(this.jibBoomMesh, pO, pB);
      updateCylinderBetween(this.jibTieMesh, pA, pB);

      this.jibPinB.visible = true;
      this.jibPinB.position.copy(pB);

      this.jibBoomDyn.visible = true;
      this.jibBoomDyn.position.copy(pO).lerp(pB, 0.5);
      this.jibBoomDyn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pO).normalize());
      this.jibTieDyn.visible = true;
      this.jibTieDyn.position.copy(pA).lerp(pB, 0.5);
      this.jibTieDyn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());

      const hookWorldY = Math.max(0.64, pB.y - 0.18);
      const pHook = new THREE.Vector3(pB.x, hookWorldY, 0);
      updateCylinderBetween(this.jibCableMesh, pB, pHook);
      this.jibLoadGroup.visible = true;
      this.jibLoadGroup.position.set(pB.x, hookWorldY - 0.40, 0);
      const hasLoad = cfg.loadN > 1e-4;
      this.jibWeightDiscs.visible = hasLoad;
      if (hasLoad) {
        const ws = Math.max(0.2, Math.min(1.05, cfg.loadN / 60));
        this.jibWeightDiscs.scale.set(1, ws, 1);
        this.jibWeightDiscs.position.y = 0.16 * ws + 0.018;
      }

      this.drawDial(
        this.jibDialCanvas,
        this.jibDialTex,
        `JIB CRANE · W = ${cfg.loadN.toFixed(0)} N`,
        `Boom C=${res.jibCompressionN.toFixed(1)}N · Tie T=${res.tieTensionN.toFixed(1)}N`,
        `θ_jib=${res.jibAngleFromHorizDeg.toFixed(1)}° · θ_tie=${res.tieAngleFromHorizDeg.toFixed(1)}°`,
        '#22e56b',
      );
    } else {
      this.jibBoomMesh.visible = false;
      this.jibTieMesh.visible = false;
      this.jibBoomDyn.visible = false;
      this.jibTieDyn.visible = false;
      this.jibPinB.visible = false;
      this.jibLoadGroup.visible = false;
      this.jibCableMesh.visible = false;
      const reason = res.reason ?? 'Triangle inequality violated';
      this.drawDial(
        this.jibDialCanvas,
        this.jibDialTex,
        'JIB CRANE TRIANGLE INVALID',
        reason.slice(0, 32),
        reason.length > 32 ? reason.slice(32, 68) : 'Adjust L_tie / L_jib / H_post',
        '#ef4444',
      );
    }
  }
}
