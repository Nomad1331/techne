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
import { createSlottedWeightRig, updateSlottedWeightRig, type SlottedWeightRig } from './slottedWeights3d.js';

export type MechPickAction =
  | { kind: 'force-select'; index: number }
  | { kind: 'force-pulley-drag'; index: number; variant: 'table' | 'wallBoard' }
  | { kind: 'nonconc-drag'; index: number }
  | { kind: 'bell-load-drag'; index: number }
  | { kind: 'bell-tension-drag' }
  | { kind: 'bell-tension-nudge'; deltaN: number }
  | { kind: 'beam-load-drag'; index: number }
  | { kind: 'beam-support-drag'; which: 'A' | 'B' }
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
  weightRig: SlottedWeightRig;
  hangerGroup: THREE.Group;
  wheelMesh: THREE.Mesh;
  wheelMat: THREE.MeshStandardMaterial;
}

interface WallBoardHangerNode {
  eyelet: THREE.Mesh;
  cord: THREE.Mesh;
  weightRig: SlottedWeightRig;
}

interface BellCrankLoadAssembly {
  group: THREE.Group;
  stirrup: THREE.Group;
  hookWire: THREE.Mesh;
  weightRig: SlottedWeightRig;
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
 * - AMRD-01 & AMRD-02: Circular 360-deg Force Table with rim pulleys & silver slotted weights
 * - AMRD-03 & AMRD-04: Hanging Wall Board + perforated rectangular plate + top-left/top-right corner pulleys (Lami & Non-Concurrent)
 * - AMRD-05: Wood & Steel Bell Crank Lever with handwheel spring balance, safety chain, notched ruler, & blue load stirrups
 * - AMRD-06: Jib Crane Boom & Tie Apparatus
 */
export class MechanicsStaticsRigs {
  readonly forceTableGroup = new THREE.Group();
  readonly wallBoardGroup = new THREE.Group();
  readonly bellCrankGroup = new THREE.Group();
  readonly jibCraneGroup = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];

  // Shared materials
  private readonly steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.72 });
  private readonly darkIronMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.45 });
  private readonly brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.28, metalness: 0.82 });
  private readonly aluminumMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.78 });
  private readonly hardwoodMat = new THREE.MeshStandardMaterial({ color: 0x7c3f18, roughness: 0.55, metalness: 0.08 });
  private readonly woodLightMat = new THREE.MeshStandardMaterial({ color: 0x9a5624, roughness: 0.58, metalness: 0.06 });
  private readonly laminateMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.06 });
  private readonly yellowCapMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.38, metalness: 0.15 });
  private readonly blueStirrupMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.38, metalness: 0.42 });
  private readonly cordMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  // AMRD-01 / 02 Circular 360-deg Force Table refs
  private readonly ftRingMesh: THREE.Mesh;
  private readonly ftPulleys: PulleyAssembly[] = [];
  private readonly ftCanvas: HTMLCanvasElement;
  private readonly ftTex: THREE.CanvasTexture;

  // AMRD-03 / 04 Hanging Wall Board + Suspended Perforated Plate refs
  private readonly wbCanvas: HTMLCanvasElement;
  private readonly wbTex: THREE.CanvasTexture;
  private readonly wbPlatePivot = new THREE.Group();
  private readonly wbLeftIdlerGroup = new THREE.Group();
  private readonly wbLeftPulleyGroup = new THREE.Group();
  private readonly wbLeftDiagCord: THREE.Mesh;
  private readonly wbLeftBridgeCord: THREE.Mesh;
  private readonly wbLeftDropCord: THREE.Mesh;
  private readonly wbLeftWeightRig: SlottedWeightRig;
  private readonly wbRightIdlerGroup = new THREE.Group();
  private readonly wbRightPulleyGroup = new THREE.Group();
  private readonly wbRightDiagCord: THREE.Mesh;
  private readonly wbRightBridgeCord: THREE.Mesh;
  private readonly wbRightDropCord: THREE.Mesh;
  private readonly wbRightWeightRig: SlottedWeightRig;
  private readonly wbPlateHangers: WallBoardHangerNode[] = [];
  private readonly wbReadoutCanvas: HTMLCanvasElement;
  private readonly wbReadoutTex: THREE.CanvasTexture;
  private readonly wbExtraHoles: THREE.Mesh[] = [];

  // AMRD-05 Wood & Steel Bell Crank Lever refs
  private readonly bcLeverPivot = new THREE.Group();
  private readonly bcVertArm: THREE.Mesh;
  private readonly bcVertCollar: THREE.Mesh;
  private readonly bcSpringCarriage = new THREE.Group();
  private readonly bcSpringPointer: THREE.Mesh;
  private readonly bcSpringLeadScrew: THREE.Mesh;
  private readonly bcSpringRod: THREE.Mesh;
  private readonly bcThumbScrew: THREE.Group;
  private readonly bcWeightGroups: BellCrankLoadAssembly[] = [];
  private readonly bcChainLinks: THREE.Mesh[] = [];
  private readonly bcDialCanvas: HTMLCanvasElement;
  private readonly bcDialTex: THREE.CanvasTexture;
  private readonly bcSpringScaleTex: THREE.CanvasTexture;
  private readonly bcZeroLed: THREE.Mesh;

  // AMRD-06 Jib Crane refs
  private readonly jibPedestalMesh: THREE.Mesh;
  private readonly jibPostMesh: THREE.Mesh;
  private readonly jibBoomMesh: THREE.Mesh;
  private readonly jibTieMesh: THREE.Mesh;
  private readonly jibBoomDyn: THREE.Mesh;
  private readonly jibTieDyn: THREE.Mesh;
  private readonly jibPinA: THREE.Mesh;
  private readonly jibPinB: THREE.Mesh;
  private readonly jibCableMesh: THREE.Mesh;
  private readonly jibWeightRig: SlottedWeightRig;
  private readonly jibDialCanvas: HTMLCanvasElement;
  private readonly jibDialTex: THREE.CanvasTexture;

  constructor() {
    // ── 1. AMRD-01 & AMRD-02 Circular 360-deg Force Table ─────────────────
    this.forceTableGroup.visible = false;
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

      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.036, 20), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(1.75, -0.04, 0);
      const axlePin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 10), this.brassMat);
      axlePin.rotation.x = Math.PI / 2;
      axlePin.position.set(1.75, -0.04, 0);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), this.cordMat);
      const dropCord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.50, 8), this.cordMat);
      dropCord.position.set(1.82, -0.29, 0);

      // Slotted silver mass carrier suspended cleanly from r = 1.82, y = -0.54
      const weightRig = createSlottedWeightRig({ radius: 0.086, stemLen: 0.28, accentColor: WEIGHT_COLORS[i % WEIGHT_COLORS.length] });
      const hangerGroup = weightRig.group;
      hangerGroup.position.set(1.82, -0.54, 0);

      tagMechPick(clampGroup, { kind: 'force-pulley-drag', index: i, variant: 'table' }, `Drag Pulley F${i + 1} around 360° Rim`);
      tagMechPick(wheel, { kind: 'force-pulley-drag', index: i, variant: 'table' }, `Drag Pulley F${i + 1} around 360° Rim`);
      tagMechPick(hangerGroup, { kind: 'force-select', index: i }, `Force F${i + 1} Slotted Silver Masses (+2 N)`);
      this.interactiveObjects.push(clampGroup, wheel, hangerGroup);

      pGroup.add(clampGroup, wheel, axlePin, dropCord, hangerGroup);
      this.forceTableGroup.add(pGroup, cord);
      this.ftPulleys.push({
        armPivot: pGroup,
        cordMesh: cord,
        dropCordMesh: dropCord,
        weightRig,
        hangerGroup,
        wheelMesh: wheel,
        wheelMat,
      });
    }

    // ── 2. AMRD-03 & AMRD-04 Hanging Wall Board + Suspended Perforated Plate ──
    this.wallBoardGroup.visible = false;
    const wbFootL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 1.25), this.darkIronMat);
    wbFootL.position.set(-1.66, 0.06, 0);
    const wbFootR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 1.25), this.darkIronMat);
    wbFootR.position.set(1.66, 0.06, 0);
    const wbStileL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.75, 0.12), this.darkIronMat);
    wbStileL.position.set(-1.66, 1.48, -0.10);
    const wbStileR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.75, 0.12), this.darkIronMat);
    wbStileR.position.set(1.66, 1.48, -0.10);

    // Warm wooden board framing a crisp white tracing paper interior (bottom rail above table so central weight hangs freely!)
    const wbFrameTop = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.12, 0.11), this.woodLightMat);
    wbFrameTop.position.set(0, 2.80, -0.07);
    const wbFrameBot = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.12, 0.11), this.woodLightMat);
    wbFrameBot.position.set(0, 0.62, -0.07);
    const wbFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.30, 0.11), this.woodLightMat);
    wbFrameL.position.set(-1.68, 1.71, -0.07);
    const wbFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.30, 0.11), this.woodLightMat);
    wbFrameR.position.set(1.68, 1.71, -0.07);

    this.wbCanvas = document.createElement('canvas');
    this.wbCanvas.width = 860;
    this.wbCanvas.height = 560;
    this.wbTex = new THREE.CanvasTexture(this.wbCanvas);
    this.wbTex.colorSpace = THREE.SRGBColorSpace;
    this.wbTex.anisotropy = 4;
    const wbBackingSheet = new THREE.Mesh(
      new THREE.PlaneGeometry(3.24, 2.06),
      new THREE.MeshBasicMaterial({ map: this.wbTex }),
    );
    wbBackingSheet.position.set(0, 1.71, -0.02);

    this.wbReadoutCanvas = document.createElement('canvas');
    this.wbReadoutCanvas.width = 560;
    this.wbReadoutCanvas.height = 120;
    this.wbReadoutTex = new THREE.CanvasTexture(this.wbReadoutCanvas);
    this.wbReadoutTex.colorSpace = THREE.SRGBColorSpace;
    const wbReadoutPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.48),
      new THREE.MeshBasicMaterial({ map: this.wbReadoutTex }),
    );
    wbReadoutPanel.position.set(0, 3.16, -0.06);
    const wbReadoutPostL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.40, 0.06), this.steelMat);
    wbReadoutPostL.position.set(-0.75, 2.98, -0.10);
    const wbReadoutPostR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.40, 0.06), this.steelMat);
    wbReadoutPostR.position.set(0.75, 2.98, -0.10);
    this.wallBoardGroup.add(
      wbFootL,
      wbFootR,
      wbStileL,
      wbStileR,
      wbFrameTop,
      wbFrameBot,
      wbFrameL,
      wbFrameR,
      wbBackingSheet,
      wbReadoutPanel,
      wbReadoutPostL,
      wbReadoutPostR,
    );

    // Suspended Perforated Rectangular Plate (holes at Top-Left, Top-Right, Bottom-Center + intermediate punched holes)
    this.wbPlatePivot.position.set(0, 1.46, 0.06);
    const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.52, 0.024), this.laminateMat);
    const plateBorderTop = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.024, 0.03), this.darkIronMat);
    plateBorderTop.position.set(0, 0.255, 0);
    const plateBorderBot = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.024, 0.03), this.darkIronMat);
    plateBorderBot.position.set(0, -0.255, 0);
    const plateBorderL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.52, 0.03), this.darkIronMat);
    plateBorderL.position.set(-0.545, 0, 0);
    const plateBorderR = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.52, 0.03), this.darkIronMat);
    plateBorderR.position.set(0.545, 0, 0);
    this.wbPlatePivot.add(plateMesh, plateBorderTop, plateBorderBot, plateBorderL, plateBorderR);

    const holeCoords: Array<{ pos: [number, number]; extra: boolean }> = [
      { pos: [-0.46, 0.18], extra: false },
      { pos: [0.46, 0.18], extra: false },
      { pos: [0.0, -0.18], extra: false },
      { pos: [-0.2875, -0.18], extra: true },
      { pos: [0.2875, -0.18], extra: true },
      { pos: [0.0, 0.18], extra: true },
      { pos: [-0.2875, 0.0], extra: true },
      { pos: [0.2875, 0.0], extra: true },
    ];
    for (const { pos: [hx, hy], extra } of holeCoords) {
      const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 8, 16), this.darkIronMat);
      eyelet.position.set(hx, hy, 0.015);
      const holeCenter = new THREE.Mesh(new THREE.CircleGeometry(0.017, 12), this.darkIronMat);
      holeCenter.position.set(hx, hy, 0.016);
      this.wbPlatePivot.add(eyelet, holeCenter);
      if (extra) this.wbExtraHoles.push(eyelet, holeCenter);
    }

    // Corner Pulley helper
    const makeBoardPulley = (colHex: number, idx: number, sideLabel: string) => {
      const pg = new THREE.Group();
      const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.08), this.darkIronMat);
      yoke.rotation.z = idx === 0 ? -Math.PI / 4 : Math.PI / 4;
      yoke.position.set(idx === 0 ? 0.05 : -0.05, -0.04, 0);
      const wheelMat = new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.35, metalness: 0.7 });
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.038, 22), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.07, 12), this.brassMat);
      pin.rotation.x = Math.PI / 2;
      pg.add(yoke, wheel, pin);
      tagMechPick(pg, { kind: 'force-pulley-drag', index: idx, variant: 'wallBoard' }, `Drag ${sideLabel} Corner Pulley`);
      this.interactiveObjects.push(pg);
      this.wallBoardGroup.add(pg);
      return pg;
    };

    const makeIdlerPulley = () => {
      const ig = new THREE.Group();
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.032, 18), this.brassMat);
      wheel.rotation.x = Math.PI / 2;
      const clevis = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.06), this.darkIronMat);
      clevis.position.set(0, -0.04, 0);
      ig.add(wheel, clevis);
      ig.visible = false;
      this.wallBoardGroup.add(ig);
      return ig;
    };

    this.wbLeftIdlerGroup = makeIdlerPulley();
    this.wbRightIdlerGroup = makeIdlerPulley();
    this.wbLeftPulleyGroup = makeBoardPulley(WEIGHT_COLORS[0], 0, 'Left P');
    this.wbRightPulleyGroup = makeBoardPulley(WEIGHT_COLORS[1], 1, 'Right Q');

    this.wbLeftDiagCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
    this.wbLeftBridgeCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
    this.wbLeftDropCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
    this.wbLeftWeightRig = createSlottedWeightRig({ radius: 0.088, stemLen: 0.28, accentColor: WEIGHT_COLORS[0] });
    tagMechPick(this.wbLeftWeightRig.group, { kind: 'force-select', index: 0 }, 'Left Pulley Silver Slotted Masses (+2 N)');
    this.interactiveObjects.push(this.wbLeftWeightRig.group);

    this.wbRightDiagCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
    this.wbRightBridgeCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
    this.wbRightDropCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
    this.wbRightWeightRig = createSlottedWeightRig({ radius: 0.088, stemLen: 0.28, accentColor: WEIGHT_COLORS[1] });
    tagMechPick(this.wbRightWeightRig.group, { kind: 'force-select', index: 1 }, 'Right Pulley Silver Slotted Masses (+2 N)');
    this.interactiveObjects.push(this.wbRightWeightRig.group);

    this.wallBoardGroup.add(
      this.wbPlatePivot,
      this.wbLeftDiagCord,
      this.wbLeftBridgeCord,
      this.wbLeftDropCord,
      this.wbLeftWeightRig.group,
      this.wbRightDiagCord,
      this.wbRightBridgeCord,
      this.wbRightDropCord,
      this.wbRightWeightRig.group,
    );

    // Central + additional punched-hole hanging weights attached to the plate (indices 2..5)
    for (let i = 0; i < 4; i++) {
      const forceIdx = i + 2;
      const col = WEIGHT_COLORS[forceIdx % WEIGHT_COLORS.length];
      const eyelet = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 12), this.brassMat);
      eyelet.rotation.x = Math.PI / 2;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 8), this.cordMat);
      const weightRig = createSlottedWeightRig({ radius: 0.084, stemLen: 0.26, accentColor: col });
      tagMechPick(eyelet, { kind: 'nonconc-drag', index: forceIdx }, `Drag Plate Weight F${forceIdx + 1} across Punched Holes`);
      tagMechPick(weightRig.group, { kind: 'nonconc-drag', index: forceIdx }, `Drag Plate Weight F${forceIdx + 1} across Punched Holes`);
      this.interactiveObjects.push(eyelet, weightRig.group);
      this.wbPlatePivot.add(eyelet);
      this.wallBoardGroup.add(cord, weightRig.group);
      this.wbPlateHangers.push({ eyelet, cord, weightRig });
    }

    // ── 3. AMRD-05 Wood & Steel Bell Crank Lever Apparatus (img1 replica) ─
    this.bellCrankGroup.visible = false;
    // Four rubber corner feet resting cleanly on desk y = 0.01
    for (const [fx, fz] of [
      [-2.24, -0.48],
      [-0.18, -0.48],
      [-2.24, 0.48],
      [-0.18, 0.48],
    ]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.14), this.hardwoodMat);
      foot.position.set(fx, 0.04, fz);
      this.bellCrankGroup.add(foot);
    }
    const bcBaseWood = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.09, 1.12), this.hardwoodMat);
    bcBaseWood.position.set(-1.20, 0.115, 0);
    const bcBaseLaminate = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.025, 0.96), this.laminateMat);
    bcBaseLaminate.position.set(-1.20, 0.165, 0);

    // Front Engraved Plaque "BELL CRANK LEVER APPARATUS"
    const bcNameCanvas = document.createElement('canvas');
    bcNameCanvas.width = 460;
    bcNameCanvas.height = 56;
    const bnCtx = bcNameCanvas.getContext('2d')!;
    bnCtx.fillStyle = '#e2e8f0';
    bnCtx.fillRect(0, 0, 460, 56);
    bnCtx.fillStyle = '#7c2d12';
    bnCtx.font = 'bold 24px "IBM Plex Mono", monospace';
    bnCtx.textAlign = 'center';
    bnCtx.textBaseline = 'middle';
    bnCtx.fillText('BELL CRANK LEVER APPARATUS', 230, 28);
    const bcNameTex = new THREE.CanvasTexture(bcNameCanvas);
    bcNameTex.colorSpace = THREE.SRGBColorSpace;
    const bcNamePlaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.24, 0.088),
      new THREE.MeshBasicMaterial({ map: bcNameTex }),
    );
    bcNamePlaque.position.set(-1.20, 0.115, 0.566);

    // Tall Left Wooden Tension Pillar + Triangular Diagonal Gusset Brace
    const bcLeftPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.08, 0.24), this.hardwoodMat);
    bcLeftPost.position.set(-2.12, 1.20, 0.02);
    const gussetShape = new THREE.Shape();
    gussetShape.moveTo(0, 0);
    gussetShape.lineTo(0.38, 0);
    gussetShape.lineTo(0, 0.44);
    gussetShape.closePath();
    const bcGusset = new THREE.Mesh(
      new THREE.ExtrudeGeometry(gussetShape, { depth: 0.12, bevelEnabled: false }),
      this.woodLightMat,
    );
    bcGusset.position.set(-2.01, 0.175, -0.04);

    // Fulcrum Clevis Upright + Brass Axle Pin at (-0.25, 0.88, 0.06)
    const bcFulcrumCheekF = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 0.05), this.darkIronMat);
    bcFulcrumCheekF.position.set(-0.25, 0.56, 0.12);
    const bcFulcrumCheekB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 0.05), this.darkIronMat);
    bcFulcrumCheekB.position.set(-0.25, 0.56, -0.02);
    const bcPivotAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.24, 16), this.brassMat);
    bcPivotAxle.rotation.x = Math.PI / 2;
    bcPivotAxle.position.set(-0.25, 0.88, 0.05);

    // Level Calibration Reference Bracket + Status Beacon on far overhanging stand edge (-0.08, 0.88)
    const zeroStand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), this.steelMat);
    zeroStand.position.set(-0.08, 0.53, 0.16);
    this.bcZeroLed = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.11, 12), new THREE.MeshBasicMaterial({ color: 0x22e56b }));
    this.bcZeroLed.rotation.z = Math.PI / 2;
    this.bcZeroLed.position.set(-0.03, 0.88, 0.16);

    this.bellCrankGroup.add(
      bcBaseWood,
      bcBaseLaminate,
      bcNamePlaque,
      bcLeftPost,
      bcGusset,
      bcFulcrumCheekF,
      bcFulcrumCheekB,
      bcPivotAxle,
      zeroStand,
      this.bcZeroLed,
    );

    // Pivoted Hardwood L-Shaped Bell Crank Lever extending RIGHT (+X) & UP (+Y)
    this.bcLeverPivot.position.set(-0.25, 0.88, 0.05);
    const bcHorizBeam = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.10, 0.07), this.woodLightMat);
    bcHorizBeam.position.set(0.95, 0, 0);

    // Carved square top notches along horizontal beam (0.05m .. 0.40m * 4.2 = 0.21..1.68)
    for (let k = 1; k <= 8; k++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.076), this.darkIronMat);
      notch.position.set(k * 0.21, 0.046, 0);
      this.bcLeverPivot.add(notch);
    }

    // Yellow/Brass Centimeter Ruler along lower edge of horizontal arm
    const bcRulerCanvas = document.createElement('canvas');
    bcRulerCanvas.width = 512;
    bcRulerCanvas.height = 40;
    const crCtx = bcRulerCanvas.getContext('2d')!;
    crCtx.fillStyle = '#eab308';
    crCtx.fillRect(0, 0, 512, 40);
    crCtx.fillStyle = '#0f172a';
    crCtx.strokeStyle = '#0f172a';
    crCtx.font = 'bold 14px "IBM Plex Mono", monospace';
    crCtx.textAlign = 'center';
    for (let cm = 0; cm <= 40; cm += 5) {
      const px = 22 + (cm / 40) * 468;
      crCtx.lineWidth = cm % 10 === 0 ? 2.5 : 1.5;
      crCtx.beginPath(); crCtx.moveTo(px, 0); crCtx.lineTo(px, cm % 10 === 0 ? 16 : 10); crCtx.stroke();
      if (cm % 10 === 0) crCtx.fillText(`${cm}cm`, px, 32);
    }
    const bcRulerTex = new THREE.CanvasTexture(bcRulerCanvas);
    bcRulerTex.colorSpace = THREE.SRGBColorSpace;
    const bcRulerStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.045), new THREE.MeshBasicMaterial({ map: bcRulerTex }));
    bcRulerStrip.position.set(0.94, -0.026, 0.038);

    // Vertical Hardwood Arm + Top Hook Collar
    this.bcVertArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.44, 0.07), this.woodLightMat);
    this.bcVertArm.position.set(0, 0.72, 0);
    this.bcVertCollar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.11), this.brassMat);
    this.bcLeverPivot.add(bcHorizBeam, bcRulerStrip, this.bcVertArm, this.bcVertCollar);

    // 4 Draggable Blue Rectangular Loop Stirrups + Hanging Silver Slotted Weights
    for (let i = 0; i < 4; i++) {
      const wg = new THREE.Group();
      const stirrup = new THREE.Group();
      const stTop = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.02, 0.12), this.blueStirrupMat);
      stTop.position.set(0, 0.068, 0);
      const stL = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.22, 0.026), this.blueStirrupMat);
      stL.position.set(0, -0.032, 0.052);
      const stR = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.22, 0.026), this.blueStirrupMat);
      stR.position.set(0, -0.032, -0.052);
      const stBot = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.02, 0.12), this.blueStirrupMat);
      stBot.position.set(0, -0.145, 0);
      stirrup.add(stTop, stL, stR, stBot);

      const hookWire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 8), this.steelMat);
      hookWire.position.set(0, -0.195, 0);

      const weightRig = createSlottedWeightRig({ radius: 0.088, stemLen: 0.25, accentColor: WEIGHT_COLORS[i] });
      weightRig.group.position.set(0, -0.235, 0);

      wg.add(stirrup, hookWire, weightRig.group);
      tagMechPick(stirrup, { kind: 'bell-load-drag', index: i }, `Drag Stirrup W${i + 1} along Notched Lever Arm`);
      tagMechPick(weightRig.group, { kind: 'bell-load-drag', index: i }, `Drag Slotted Weight W${i + 1} along Beam`);
      this.interactiveObjects.push(stirrup, weightRig.group);

      this.bcLeverPivot.add(wg);
      this.bcWeightGroups.push({ group: wg, stirrup, hookWire, weightRig });
    }
    this.bellCrankGroup.add(this.bcLeverPivot);

    // Safety Link Chain draping continuously from upper vertical arm hook to baseplate (img1 anti-drop chain)
    for (let c = 0; c < 24; c++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 12), this.steelMat);
      link.rotation.y = (c % 2) * (Math.PI / 2);
      this.bellCrankGroup.add(link);
      this.bcChainLinks.push(link);
    }

    // Horizontal Spring Balance Carriage mounted on Left Wooden Pillar (img1 yellow-collar tubular barrel + black star handwheel)
    const scaleCanvas = document.createElement('canvas');
    scaleCanvas.width = 256;
    scaleCanvas.height = 64;
    const sCtx = scaleCanvas.getContext('2d')!;
    sCtx.fillStyle = '#f8fafc';
    sCtx.fillRect(0, 0, 256, 64);
    sCtx.fillStyle = '#0f172a';
    sCtx.strokeStyle = '#0f172a';
    sCtx.lineWidth = 2;
    sCtx.font = 'bold 14px "IBM Plex Mono", monospace';
    for (let n = 0; n <= 60; n += 10) {
      const px = 18 + (n / 60) * 220;
      sCtx.beginPath(); sCtx.moveTo(px, 0); sCtx.lineTo(px, 22); sCtx.stroke();
      sCtx.fillText(`${n}`, px - 8, 46);
    }
    this.bcSpringScaleTex = new THREE.CanvasTexture(scaleCanvas);
    this.bcSpringScaleTex.colorSpace = THREE.SRGBColorSpace;

    this.bcSpringCarriage.position.set(0, 1.85, 0.05);
    // Silver tubular housing centered around x = -1.48 with yellow end collar at x = -1.14
    const barrelOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.66, 20),
      this.aluminumMat,
    );
    barrelOuter.rotation.z = Math.PI / 2;
    barrelOuter.position.set(-1.46, 0, 0);
    const scaleStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.095),
      new THREE.MeshBasicMaterial({ map: this.bcSpringScaleTex }),
    );
    scaleStrip.position.set(-1.46, 0, 0.07);
    const yellowCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.11, 20), this.yellowCapMat);
    yellowCollar.rotation.z = Math.PI / 2;
    yellowCollar.position.set(-1.12, 0, 0);
    this.bcSpringPointer = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.115, 0.022), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    this.bcSpringPointer.position.set(-1.72, 0, 0.075);

    this.bcSpringLeadScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 12), this.brassMat);
    this.bcSpringLeadScrew.rotation.z = Math.PI / 2;
    this.bcSpringLeadScrew.position.set(-2.06, 0, 0);

    // Black fluted star handwheel knob on outer -X face of left wooden post
    this.bcThumbScrew = new THREE.Group();
    this.bcThumbScrew.position.set(-2.36, 0, 0);
    const hwCore = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 18), this.darkIronMat);
    hwCore.rotation.z = Math.PI / 2;
    this.bcThumbScrew.add(hwCore);
    for (let r = 0; r < 6; r++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.25, 0.038), this.darkIronMat);
      rib.rotation.x = (r * Math.PI) / 6;
      this.bcThumbScrew.add(rib);
    }
    const hwHub = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.075, 12), this.brassMat);
    hwHub.rotation.z = Math.PI / 2;
    this.bcThumbScrew.add(hwHub);

    tagMechPick(this.bcThumbScrew, { kind: 'bell-tension-drag' }, 'Drag or Click Black Handwheel to Adjust Spring Tension');
    this.interactiveObjects.push(this.bcThumbScrew);

    this.bcSpringCarriage.add(barrelOuter, scaleStrip, yellowCollar, this.bcSpringPointer, this.bcSpringLeadScrew, this.bcThumbScrew);
    this.bcSpringRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 10), this.steelMat);

    this.bcDialCanvas = document.createElement('canvas');
    this.bcDialCanvas.width = 480;
    this.bcDialCanvas.height = 140;
    this.bcDialTex = new THREE.CanvasTexture(this.bcDialCanvas);
    this.bcDialTex.colorSpace = THREE.SRGBColorSpace;
    const bcDisplayPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.55, 0.07), this.steelMat);
    bcDisplayPost.position.set(-1.18, 1.44, -0.22);
    const bcDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 0.44),
      new THREE.MeshBasicMaterial({ map: this.bcDialTex }),
    );
    bcDisplay.position.set(-1.18, 2.75, -0.15);
    this.bellCrankGroup.add(this.bcSpringCarriage, this.bcSpringRod, bcDisplayPost, bcDisplay);

    // ── 4. AMRD-06 Jib Crane Boom & Tie Rig ──────────────────────────────
    this.jibCraneGroup.visible = false;
    const jibBase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 1.3), this.darkIronMat);
    jibBase.position.set(0, 0.09, 0);
    this.jibPedestalMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1, 16), this.darkIronMat);
    this.jibPostMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1, 16), this.steelMat);
    this.jibBoomMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1, 14), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.65 }));
    this.jibTieMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 10), this.brassMat);

    this.jibBoomDyn = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.32, 16), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.5 }));
    this.jibTieDyn = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 14), this.brassMat);
    tagMechPick(this.jibTieMesh, { kind: 'jib-tie-nudge', deltaM: 0.1 }, 'Click Tie Rod (+0.10 m Length)');
    tagMechPick(this.jibTieDyn, { kind: 'jib-tie-nudge', deltaM: 0.1 }, 'Click Tie Dynamometer (+0.10 m)');
    this.interactiveObjects.push(this.jibTieMesh, this.jibTieDyn);

    this.jibPinA = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), this.brassMat);
    this.jibPinB = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 14), this.brassMat);
    this.jibCableMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1, 8), this.cordMat);

    this.jibWeightRig = createSlottedWeightRig({ radius: 0.115, stemLen: 0.36, accentColor: 0xef4444 });
    tagMechPick(this.jibWeightRig.group, { kind: 'jib-load-cycle' }, 'Click Jib Hanging Mass (Cycle Load W)');
    this.interactiveObjects.push(this.jibWeightRig.group);

    this.jibDialCanvas = document.createElement('canvas');
    this.jibDialCanvas.width = 500;
    this.jibDialCanvas.height = 140;
    this.jibDialTex = new THREE.CanvasTexture(this.jibDialCanvas);
    this.jibDialTex.colorSpace = THREE.SRGBColorSpace;
    const jibReadoutPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.72, 0.08), this.steelMat);
    jibReadoutPost.position.set(1.35, 0.96, -0.39);
    const jibReadout = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.44),
      new THREE.MeshBasicMaterial({ map: this.jibDialTex }),
    );
    jibReadout.position.set(1.35, 1.9, -0.34);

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
      this.jibWeightRig.group,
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
    const isPoly = cfg.variant === 'polygon';
    const sys = solveCoplanarSystem(cfg.forces);
    const isBalanced = isPoly ? sys.inEquilibrium : sys.resultantN <= 0.05;

    const ctx = this.ftCanvas.getContext('2d')!;
    const cx = 512;
    const cy = 512;
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.fillStyle = '#e2e6ec';
    ctx.beginPath();
    ctx.arc(cx, cy, 506, 0, Math.PI * 2);
    ctx.fill();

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

    if (isPoly) {
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 26px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('POLYGON FORCE TABLE', cx, cy - 175);
    }

    ctx.fillStyle = !isBalanced ? '#dc2626' : '#15803d';
    ctx.font = 'bold 32px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      isPoly
        ? isBalanced
          ? 'POLYGON CLOSED (PIN FREE)'
          : `OPEN GAP R = ${sys.closureGapN.toFixed(2)} N`
        : isBalanced
          ? 'EQUILIBRIUM (PIN FREE)'
          : `NET R = ${sys.resultantN.toFixed(2)} N @ ${sys.resultantAngleDeg.toFixed(1)}°`,
      cx,
      cy + 165,
    );
    this.ftTex.needsUpdate = true;

    const offset = isBalanced ? 0 : Math.min(0.073, 0.015 + Math.max(0, sys.resultantN - 0.05) * 0.02);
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
      const wheelTop = new THREE.Vector3(Math.cos(rad) * 1.75, 1.47, -Math.sin(rad) * 1.75);
      updateCylinderBetween(p.cordMesh, ringWorld, wheelTop);

      const hasLoad = f.magnitudeN > 1e-4;
      p.cordMesh.visible = hasLoad;
      p.dropCordMesh.visible = hasLoad;
      updateSlottedWeightRig(p.weightRig, f.magnitudeN, { hideWhenZero: true });
    }
  }

  /**
   * Synchronizes the shared Hanging Wall Board + Suspended Perforated Rectangular Plate (img3)
   * for both AMRD-03 (non-concurrent 2D plate equilibrium) and AMRD-04 (Lami 3-cord theorem).
   */
  syncWallBoard(cfg: MechForceRigConfig) {
    const isLami = cfg.variant === 'lami';
    for (const hMesh of this.wbExtraHoles) {
      hMesh.visible = !isLami;
    }
    const sys = solveCoplanarSystem(cfg.forces);
    const lami =
      isLami && cfg.forces.length === 3
        ? solveLamiTheorem({ forces: [cfg.forces[0], cfg.forces[1], cfg.forces[2]] })
        : null;
    const isBalanced = isLami ? Boolean(lami?.isBalanced) : sys.inEquilibrium;
    const halfPlaneFail = Boolean(isLami && lami && lami.valid && !lami.canEquilibrateFromAngles);

    // Plate deflection around static home (0, 1.46, 0.06) based on net moment around plate center + force residual
    const halfL = cfg.barLengthM * 0.5;
    const sumMomentCenterNm = cfg.forces.reduce((acc, f) => {
      const r = (f.angleDeg * Math.PI) / 180;
      const fx = f.magnitudeN * Math.cos(r);
      const fy = f.magnitudeN * Math.sin(r);
      return acc + ((f.xM - halfL) * fy - f.yM * fx);
    }, 0);
    const tiltRad = isBalanced ? 0 : Math.max(-0.22, Math.min(0.22, sumMomentCenterNm * 0.06));
    const dispX = isBalanced ? 0 : Math.max(-0.16, Math.min(0.16, sys.sumFxN * 0.008));
    const dispY = isBalanced ? 0 : Math.max(-0.14, Math.min(0.14, sys.sumFyN * 0.008));
    this.wbPlatePivot.position.set(dispX, 1.46 + dispY, 0.06);
    this.wbPlatePivot.rotation.z = tiltRad;
    this.wbPlatePivot.updateMatrixWorld(true);

    const holeWorldFromNormalized = (xM: number, yM: number): THREE.Vector3 => {
      const lx = Math.max(-0.46, Math.min(0.46, (xM / Math.max(0.4, cfg.barLengthM) - 0.5) * 1.15));
      const ly = Math.max(-0.18, Math.min(0.18, yM));
      return new THREE.Vector3(lx, ly, 0).applyMatrix4(this.wbPlatePivot.matrixWorld);
    };

    const routeCornerPulley = (
      fIdx: number,
      defaultHole: [number, number],
      sideSign: -1 | 1,
      pulleyGroup: THREE.Group,
      idlerGroup: THREE.Group,
      diagCord: THREE.Mesh,
      bridgeCord: THREE.Mesh,
      dropCord: THREE.Mesh,
      weightRig: SlottedWeightRig,
    ) => {
      const f = cfg.forces[fIdx];
      const active = Boolean(f);
      pulleyGroup.visible = active;
      diagCord.visible = active;
      bridgeCord.visible = false;
      idlerGroup.visible = false;
      dropCord.visible = active;
      if (!f) {
        updateSlottedWeightRig(weightRig, 0, { hideWhenZero: true });
        return null;
      }

      const holeW = isLami
        ? new THREE.Vector3(defaultHole[0], defaultHole[1], 0).applyMatrix4(this.wbPlatePivot.matrixWorld)
        : holeWorldFromNormalized(f.xM, f.yM);

      const rad = (f.angleDeg * Math.PI) / 180;
      const dirX = Math.cos(rad);
      const dirY = Math.sin(rad);
      const sideBorderX = sideSign * 1.72;
      const topBorderY = 2.82;

      // Intersect ray (holeW + t*dir) against upper/outer frame borders while always dropping vertical hanger outside +-1.81
      const tSide = Math.abs(dirX) > 1e-3 && Math.sign(dirX) === sideSign ? (sideBorderX - holeW.x) / dirX : 99;
      const tTop = dirY > 1e-3 ? (topBorderY - holeW.y) / dirY : 99;

      let contactPt: THREE.Vector3;
      const outerCornerPt = new THREE.Vector3(sideSign * 1.76, Math.min(topBorderY, Math.max(0.95, holeW.y + Math.max(0, tSide) * dirY)), 0.06);

      if (tTop > 0 && tTop < tSide && Math.abs(dirX) < 0.88) {
        // Steep ray exits through top wooden frame first -> inner guide pulley routes along top rail to outer corner pulley
        const topX = Math.max(-1.62, Math.min(1.62, holeW.x + tTop * dirX));
        const idlerPt = new THREE.Vector3(topX, topBorderY, 0.06);
        idlerGroup.visible = true;
        idlerGroup.position.copy(idlerPt);
        contactPt = idlerPt;
        outerCornerPt.set(sideSign * 1.76, topBorderY, 0.06);
        updateCylinderBetween(bridgeCord, idlerPt, outerCornerPt);
      } else {
        // Clamp pulley cleanly along the corner/side stile
        const clampedY = Math.max(0.95, Math.min(topBorderY, holeW.y + (Number.isFinite(tSide) && tSide > 0 ? tSide : 1.2) * dirY));
        outerCornerPt.set(sideSign * 1.76, clampedY, 0.06);
        contactPt = outerCornerPt;
      }

      pulleyGroup.position.copy(outerCornerPt);
      const hasLoad = f.magnitudeN > 1e-4;
      diagCord.visible = hasLoad;
      dropCord.visible = hasLoad;
      bridgeCord.visible = bridgeCord.visible && hasLoad;

      if (hasLoad) {
        updateCylinderBetween(diagCord, holeW, contactPt);
        const dropX = outerCornerPt.x + sideSign * 0.082;
        const hangerTopY = Math.max(0.32, outerCornerPt.y - 0.85);
        updateCylinderBetween(
          dropCord,
          new THREE.Vector3(dropX, outerCornerPt.y, 0.06),
          new THREE.Vector3(dropX, hangerTopY, 0.06),
        );
        weightRig.group.position.set(dropX, hangerTopY, 0.06);
      }
      updateSlottedWeightRig(weightRig, f.magnitudeN, { hideWhenZero: true });
      return { holeW, rad, label: f.label, mag: f.magnitudeN };
    };

    const leftRay = routeCornerPulley(
      0,
      [-0.46, 0.18],
      -1,
      this.wbLeftPulleyGroup,
      this.wbLeftIdlerGroup,
      this.wbLeftDiagCord,
      this.wbLeftBridgeCord,
      this.wbLeftDropCord,
      this.wbLeftWeightRig,
    );
    const rightRay = routeCornerPulley(
      1,
      [0.46, 0.18],
      1,
      this.wbRightPulleyGroup,
      this.wbRightIdlerGroup,
      this.wbRightDiagCord,
      this.wbRightBridgeCord,
      this.wbRightDropCord,
      this.wbRightWeightRig,
    );

    // Punched-hole hanging loads (forces[2..5]: central free weight + any extra plate loads)
    const freeHoleRays: Array<{ holeW: THREE.Vector3; rad: number }> = [];
    for (let i = 0; i < this.wbPlateHangers.length; i++) {
      const fIdx = i + 2;
      const node = this.wbPlateHangers[i];
      const f = cfg.forces[fIdx];
      node.eyelet.visible = Boolean(f);
      node.cord.visible = Boolean(f);
      if (!f) {
        updateSlottedWeightRig(node.weightRig, 0, { hideWhenZero: true });
        continue;
      }

      const lx = isLami ? 0 : Math.max(-0.46, Math.min(0.46, (f.xM / Math.max(0.4, cfg.barLengthM) - 0.5) * 1.15));
      const ly = isLami ? -0.18 : Math.max(-0.18, Math.min(0.18, f.yM));
      node.eyelet.position.set(lx, ly, 0.02);
      const holeW = new THREE.Vector3(lx, ly, 0).applyMatrix4(this.wbPlatePivot.matrixWorld);
      holeW.z = 0.06;

      const hasLoad = f.magnitudeN > 1e-4;
      node.cord.visible = hasLoad;
      const isCenterHero = isLami || Math.abs(lx) < 0.08;
      // Central bottom hanger drops freely below board bottom rail (img3); flanking weights sit inside window clear of rail
      const cordLen = isCenterHero ? 0.78 : 0.34;
      const dirRad = (f.angleDeg * Math.PI) / 180;
      const pullVec = isLami && Math.abs(Math.sin(dirRad) + 1) > 0.25
        ? new THREE.Vector3(Math.cos(dirRad) * 0.45, Math.sin(dirRad) * 0.45, 0)
        : new THREE.Vector3(0, -cordLen, 0);
      const hangerTop = holeW.clone().add(pullVec);
      if (hasLoad) {
        updateCylinderBetween(node.cord, holeW, hangerTop);
        node.weightRig.group.position.copy(hangerTop);
        freeHoleRays.push({ holeW, rad: dirRad });
      }
      updateSlottedWeightRig(node.weightRig, f.magnitudeN, { hideWhenZero: true });
    }

    // Redraw tracing sheet on the white paper behind plate
    const ctx = this.wbCanvas.getContext('2d')!;
    const w = this.wbCanvas.width;
    const h = this.wbCanvas.height;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let x = 20; x < w; x += 28) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 20; y < h; y += 28) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // World [-1.62..+1.62, 0.68..2.74] -> wbCanvas [0..w, h..0]
    const toPx = (wx: number) => ((wx + 1.62) / 3.24) * w;
    const toPy = (wy: number) => h - ((wy - 0.68) / 2.06) * h;

    // Trace dashed lines of action back across white sheet (showing Lami convergence or non-concurrent lines!)
    const traceRay = (holeW: THREE.Vector3, rad: number, color: string) => {
      const px0 = toPx(holeW.x);
      const py0 = toPy(holeW.y);
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px0 - Math.cos(rad) * 380, py0 + Math.sin(rad) * 380);
      ctx.lineTo(px0 + Math.cos(rad) * 380, py0 - Math.sin(rad) * 380);
      ctx.stroke();
      ctx.restore();
    };
    if (leftRay) traceRay(leftRay.holeW, leftRay.rad, '#0284c7');
    if (rightRay) traceRay(rightRay.holeW, rightRay.rad, '#d97706');
    for (const r of freeHoleRays) traceRay(r.holeW, r.rad, '#16a34a');

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isLami ? "GRAVESAND'S LAMI TRACING BOARD" : 'PERFORATED PLATE NON-CONCURRENT RIG', w * 0.5, 34);
    if (isLami && lami) {
      ctx.fillStyle = 'rgba(248,250,252,0.92)';
      ctx.fillRect(w * 0.5 - 210, h - 46, 420, 32);
      ctx.fillStyle = halfPlaneFail ? '#dc2626' : '#0284c7';
      ctx.font = 'bold 18px "IBM Plex Mono", monospace';
      ctx.fillText(
        halfPlaneFail
          ? 'HALF-PLANE (>180° GAP) · NO INTERSECTION'
          : `α=${lami.oppositeAnglesDeg[0].toFixed(0)}°  β=${lami.oppositeAnglesDeg[1].toFixed(0)}°  γ=${lami.oppositeAnglesDeg[2].toFixed(0)}°`,
        w * 0.5,
        h - 24,
      );
    }
    this.wbTex.needsUpdate = true;

    const rCtx = this.wbReadoutCanvas.getContext('2d')!;
    rCtx.fillStyle = '#071018';
    rCtx.fillRect(0, 0, 560, 120);
    rCtx.strokeStyle = '#334155';
    rCtx.lineWidth = 4;
    rCtx.strokeRect(3, 3, 554, 114);
    rCtx.fillStyle = '#94a3b8';
    rCtx.font = 'bold 16px "IBM Plex Mono", monospace';
    rCtx.fillText(isLami ? 'AMRD-04 · LAMI THEOREM BOARD' : 'AMRD-03 · NON-CONCURRENT PLATE', 16, 28);
    rCtx.fillStyle = isBalanced ? '#22e56b' : '#f59e0b';
    rCtx.font = 'bold 22px "IBM Plex Mono", monospace';
    rCtx.fillText(
      isLami
        ? halfPlaneFail
          ? 'HALF-PLANE IMPOSSIBLE'
          : isBalanced
            ? 'LAMI RATIOS BALANCED'
            : `RESULTANT R = ${sys.resultantN.toFixed(2)} N`
        : isBalanced
          ? 'PLATE LEVEL (EQUILIBRIUM)'
          : `ΣFx=${sys.sumFxN.toFixed(1)}N · ΣFy=${sys.sumFyN.toFixed(1)}N · ΣM_O=${sys.sumMomentOriginNm.toFixed(2)}N·m`,
      16,
      70,
      528,
    );
    rCtx.fillStyle = '#e2e8f0';
    rCtx.font = '600 15px "IBM Plex Mono", monospace';
    rCtx.fillText(
      isLami && lami?.canEquilibrateFromAngles
        ? `P/sin α=${lami.lamiRatiosN[0].toFixed(1)} · Q/sin β=${lami.lamiRatiosN[1].toFixed(1)} · W/sin γ=${lami.lamiRatiosN[2].toFixed(1)}`
        : 'Drag weights between punched holes or pulleys along board edge',
      16,
      102,
      528,
    );
    this.wbReadoutTex.needsUpdate = true;
  }

  syncBellCrank(cfg: MechBellCrankConfig) {
    const res = solveBellCrankLever({
      loads: cfg.loads,
      springArmLengthM: cfg.springArmLengthM,
      springTensionN: cfg.springTensionN,
      leverAngleDeg: cfg.leverAngleDeg,
    });

    // Horizontal arm extends RIGHT (+X): tiltDeg < 0 dips RIGHT end down (-Z right-handed rotation)
    const tiltRad = (res.tiltDeg * Math.PI) / 180;
    this.bcLeverPivot.rotation.z = tiltRad;

    // Vertical arm angle relative to horizontal (+X): deltaAngle > 0 leans toward left post (-X)
    const deltaAngle = ((cfg.leverAngleDeg - 90) * Math.PI) / 180;
    this.bcVertArm.rotation.z = deltaAngle;
    this.bcVertArm.position.set(-Math.sin(deltaAngle) * 0.72, Math.cos(deltaAngle) * 0.72, 0);

    for (let i = 0; i < this.bcWeightGroups.length; i++) {
      const wg = this.bcWeightGroups[i];
      const item = cfg.loads[i];
      wg.group.visible = Boolean(item);
      if (!item) continue;
      wg.group.position.set(Math.max(0.21, Math.min(1.68, item.distanceM * 4.2)), 0, 0);
      // Counter-rotate weights by -tiltRad so hanging slotted masses remain strictly plumb vertical (world e.z = 0)
      wg.group.rotation.z = -tiltRad;
      wg.hookWire.visible = item.weightN > 1e-4;
      updateSlottedWeightRig(wg.weightRig, item.weightN, { hideWhenZero: true });
    }

    // Horizontal tubular spring balance carriage tracks exact transformed hook collar height
    const armLenScene = 0.35 + cfg.springArmLengthM * 2.5;
    this.bcVertCollar.position.set(-Math.sin(deltaAngle) * armLenScene, Math.cos(deltaAngle) * armLenScene, 0);
    this.bcVertCollar.rotation.z = deltaAngle;
    this.bcLeverPivot.updateMatrixWorld(true);

    const armHookWorld = new THREE.Vector3();
    this.bcVertCollar.getWorldPosition(armHookWorld);
    this.bcSpringCarriage.position.y = armHookWorld.y;

    const fracT = Math.max(0, Math.min(1, cfg.springTensionN / 60));
    this.bcSpringPointer.position.x = -1.72 + fracT * 0.52;
    this.bcThumbScrew.rotation.x = cfg.springTensionN * 0.32;
    this.bcSpringLeadScrew.scale.set(1, 0.8 + (1 - fracT) * 0.4, 1);

    const yellowCollarTip = new THREE.Vector3(-1.06, armHookWorld.y, 0.05);
    updateCylinderBetween(this.bcSpringRod, armHookWorld, yellowCollarTip);

    // Update continuous safety link chain draping from upper vertical arm collar to baseplate
    const chainTop = new THREE.Vector3(armHookWorld.x - 0.04, armHookWorld.y - 0.04, 0.05);
    const chainBot = new THREE.Vector3(-0.62, 0.19, 0.05);
    for (let c = 0; c < this.bcChainLinks.length; c++) {
      const t = (c + 0.5) / this.bcChainLinks.length;
      const p = chainTop.clone().lerp(chainBot, t);
      p.x -= Math.sin(t * Math.PI) * 0.12;
      this.bcChainLinks[c].position.copy(p);
    }

    const ledMat = this.bcZeroLed.material as THREE.MeshBasicMaterial;
    ledMat.color.setHex(res.isBalanced ? 0x22e56b : 0xf59e0b);

    this.drawDial(
      this.bcDialCanvas,
      this.bcDialTex,
      'BELL CRANK SPRING BALANCE',
      `T=${cfg.springTensionN.toFixed(1)}N · Req=${res.requiredSpringTensionN.toFixed(1)}N`,
      res.isBalanced ? 'POINTER LEVEL (0.0°)' : `Tilt ${res.tiltDeg.toFixed(1)}° · Err ${res.percentError.toFixed(1)}%`,
      res.isBalanced ? '#22e56b' : '#f59e0b',
    );
  }

  syncJibCrane(cfg: MechJibCraneConfig) {
    const res = solveJibCrane(cfg);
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

      const hookWorldY = Math.max(0.64, pB.y - 0.14);
      const pHook = new THREE.Vector3(pB.x, hookWorldY, 0);
      updateCylinderBetween(this.jibCableMesh, pB, pHook);
      this.jibWeightRig.group.position.copy(pHook);
      updateSlottedWeightRig(this.jibWeightRig, cfg.loadN, { hideWhenZero: true });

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
      this.jibWeightRig.group.visible = false;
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
