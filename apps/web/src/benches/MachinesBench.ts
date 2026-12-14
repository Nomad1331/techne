import * as THREE from 'three';
import type { DCMachineResult, TerminalRef, TransformerBenchResult } from '@techne/engine';
import type { DcMachineConfig, TransformerConfig } from '../data/experiments.js';
import type { ChassisObstacle, WireTerminalPose } from '../scene/wireRouter.js';

export type MachinesPickAction =
  | { kind: 'xf-mode-cycle' }
  | { kind: 'dcm-explode' }
  | { kind: 'dcm-field-fault' }
  | { kind: 'dcm-mode-toggle' }
  | { kind: 'terminal'; terminal: TerminalRef };

function makeFlutedKnob(color: number, radius = 0.16, depth = 0.14): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.9, radius, depth, 18),
    new THREE.MeshStandardMaterial({ color, roughness: 0.44, metalness: 0.18 }),
  );
  body.rotation.x = Math.PI / 2;
  body.position.z = depth * 0.5;
  body.castShadow = true;
  g.add(body);

  const marker = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, radius * 0.85, 0.025),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
  );
  marker.position.set(0, radius * 0.44, depth + 0.008);
  g.add(marker);
  return g;
}

function makeBindingPost(color: number): THREE.Group {
  const g = new THREE.Group();
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.092, 0.08, 12),
    new THREE.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.18 }),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.z = 0.04;
  g.add(collar);

  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.06, 0.125, 12),
    new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.82 }),
  );
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.118;
  g.add(tip);
  return g;
}

function tagPick(obj: THREE.Object3D, action: MachinesPickAction, label: string) {
  obj.traverse((child) => {
    child.userData.machineAction = action;
    child.userData.hoverLabel = label;
  });
}

function drawOled(
  canvas: HTMLCanvasElement,
  title: string,
  big: string,
  sub: string,
  accent: string,
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#071016';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 17px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(title, 12, 28, w - 24);

  ctx.fillStyle = accent;
  ctx.font = '700 28px "IBM Plex Mono", monospace';
  ctx.fillText(big, 12, 70, w - 24);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 17px "IBM Plex Mono", monospace';
  ctx.fillText(sub, 12, 108, w - 24);
}

/**
 * Extrudes a solid thick-walled cylindrical half-shell centered on the X axis.
 * Avoids paper-thin backface-culled cylinder sheets in exploded views.
 */
function makeThickArcShell(
  innerR: number,
  outerR: number,
  length: number,
  curveSegs: number,
  upperHalf: boolean,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (upperHalf) {
    shape.absarc(0, 0, outerR, 0, Math.PI, false);
    shape.absarc(0, 0, innerR, Math.PI, 0, true);
  } else {
    shape.absarc(0, 0, outerR, Math.PI, Math.PI * 2, false);
    shape.absarc(0, 0, innerR, Math.PI * 2, Math.PI, true);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: curveSegs,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extrudes a solid thick-walled octagonal outer / round-bore split generator stator half.
 */
function makeThickOctagonSplit(
  innerR: number,
  outerR: number,
  length: number,
  upperHalf: boolean,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const rOct = outerR / Math.cos(Math.PI / 8);
  const angles = upperHalf
    ? [0, Math.PI / 8, (3 * Math.PI) / 8, (5 * Math.PI) / 8, (7 * Math.PI) / 8, Math.PI]
    : [Math.PI, (9 * Math.PI) / 8, (11 * Math.PI) / 8, (13 * Math.PI) / 8, (15 * Math.PI) / 8, Math.PI * 2];

  angles.forEach((a, idx) => {
    const rad = idx === 0 || idx === angles.length - 1 ? outerR : rOct;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (idx === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  });

  if (upperHalf) {
    shape.absarc(0, 0, innerR, Math.PI, 0, true);
  } else {
    shape.absarc(0, 0, innerR, Math.PI * 2, Math.PI, true);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 20,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Populates a rotor group with laminated slotted steel core, copper winding bars,
 * end-winding overhangs, radial cooling fan blades, and multi-bar copper commutator.
 */
function buildDetailedArmature(
  rotorGroup: THREE.Group,
  opts: {
    coreRadius: number;
    coreLength: number;
    coreX: number;
    commX: number;
    commRadius: number;
    commLength: number;
    fanX?: number;
  },
) {
  const stackMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.34 });
  const toothMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.28 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.78, roughness: 0.22 });
  const copperAltMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.82, roughness: 0.2 });
  const micaMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.62 });

  // Laminated stacked armature core + inter-packet cooling ducts
  const slices = 5;
  const sliceLen = (opts.coreLength - 0.08) / slices;
  for (let i = 0; i < slices; i++) {
    const sx = opts.coreX - opts.coreLength * 0.5 + sliceLen * 0.5 + i * (opts.coreLength / slices);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(opts.coreRadius, opts.coreRadius, sliceLen, 24), stackMat);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = sx;
    disc.castShadow = true;
    rotorGroup.add(disc);
  }

  // Axial armature slot bars & steel teeth + copper coil end-winding bells
  const slotCount = 14;
  for (let s = 0; s < slotCount; s++) {
    const th = (s / slotCount) * Math.PI * 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(opts.coreLength + 0.16, 0.052, 0.052), copperMat);
    bar.position.set(opts.coreX, Math.sin(th) * (opts.coreRadius + 0.014), Math.cos(th) * (opts.coreRadius + 0.014));
    bar.rotation.x = th;
    rotorGroup.add(bar);

    const tooth = new THREE.Mesh(
      new THREE.BoxGeometry(opts.coreLength, 0.038, 0.036),
      toothMat,
    );
    const thTooth = th + Math.PI / slotCount;
    tooth.position.set(
      opts.coreX,
      Math.sin(thTooth) * (opts.coreRadius + 0.01),
      Math.cos(thTooth) * (opts.coreRadius + 0.01),
    );
    tooth.rotation.x = thTooth;
    rotorGroup.add(tooth);
  }

  for (const endSign of [-1, 1]) {
    const endTurn = new THREE.Mesh(
      new THREE.TorusGeometry(opts.coreRadius * 0.78, 0.085, 10, 22),
      copperMat,
    );
    endTurn.rotation.y = Math.PI / 2;
    endTurn.position.x = opts.coreX + endSign * (opts.coreLength * 0.5 + 0.055);
    rotorGroup.add(endTurn);
  }

  // Segmented copper commutator over insulated Bakelite sleeve
  const micaSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(opts.commRadius * 0.92, opts.commRadius * 0.92, opts.commLength + 0.04, 20),
    micaMat,
  );
  micaSleeve.rotation.z = Math.PI / 2;
  micaSleeve.position.x = opts.commX;
  rotorGroup.add(micaSleeve);

  const segCount = 16;
  for (let s = 0; s < segCount; s++) {
    const th = (s / segCount) * Math.PI * 2;
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(opts.commLength, 0.05, 0.072),
      s % 2 === 0 ? copperAltMat : copperMat,
    );
    seg.position.set(opts.commX, Math.sin(th) * opts.commRadius, Math.cos(th) * opts.commRadius);
    seg.rotation.x = -th;
    rotorGroup.add(seg);
  }

  // Radial steel cooling fan on drive end
  if (opts.fanX !== undefined) {
    const fanHub = new THREE.Mesh(
      new THREE.CylinderGeometry(opts.coreRadius * 0.45, opts.coreRadius * 0.45, 0.1, 16),
      toothMat,
    );
    fanHub.rotation.z = Math.PI / 2;
    fanHub.position.x = opts.fanX;
    rotorGroup.add(fanHub);
    for (let b = 0; b < 8; b++) {
      const th = (b / 8) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, opts.coreRadius * 0.62, 0.024), toothMat);
      blade.position.set(
        opts.fanX,
        Math.sin(th) * (opts.coreRadius * 0.62),
        Math.cos(th) * (opts.coreRadius * 0.62),
      );
      blade.rotation.x = th;
      blade.rotation.y = 0.35;
      rotorGroup.add(blade);
    }
  }
}

/**
 * Modular electrical machines benches:
 * - BEEE-07: Single-Phase Variac, Laminated Transformer Core, Wattmeter & Load Bank
 * - BEEE-08: Distinct TEFC Industrial DC Shunt Motor + Prony Brake vs Coupled Prime-Mover DC Shunt Generator M-G Set
 */
export class MachinesBench3D {
  readonly group = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];

  private readonly xfGroup = new THREE.Group();
  private readonly dcmGroup = new THREE.Group();
  private readonly xfObstacles: ChassisObstacle[] = [];
  private readonly dcmObstacles: ChassisObstacle[] = [];
  private readonly xfTerminals = new Map<TerminalRef, { anchor: THREE.Object3D; normal: THREE.Vector3 }>();

  // Transformer dynamic visuals
  private readonly variacDial: THREE.Object3D;
  private readonly modeDial: THREE.Object3D;
  private readonly xfPriCanvas: HTMLCanvasElement;
  private readonly xfPriTex: THREE.CanvasTexture;
  private readonly xfSecCanvas: HTMLCanvasElement;
  private readonly xfSecTex: THREE.CanvasTexture;
  private readonly loadGlowMat: THREE.MeshStandardMaterial;

  // BEEE-08 Console + Mode-Switched Assemblies
  private readonly dcMotorAssembly = new THREE.Group();
  private readonly dcGeneratorAssembly = new THREE.Group();

  private readonly motorRotorGroup = new THREE.Group();
  private readonly motorCutoutCover = new THREE.Group();
  private readonly motorFrontBell = new THREE.Group();
  private readonly motorRearBell = new THREE.Group();
  private readonly motorGuides = new THREE.Group();
  private readonly motorStarterArm: THREE.Object3D;
  private readonly motorBrakeScaleLeft: THREE.Object3D;
  private readonly motorBrakeScaleRight: THREE.Object3D;

  private readonly genRotorGroup = new THREE.Group();
  private readonly genCutoutCover = new THREE.Group();
  private readonly genFrontBell = new THREE.Group();
  private readonly genRearBell = new THREE.Group();
  private readonly genGuides = new THREE.Group();
  private readonly genBulbMats: THREE.MeshStandardMaterial[] = [];
  private readonly genLoadSlider: THREE.Object3D;

  private readonly dcmSupplyDial: THREE.Object3D;
  private readonly fieldRheoSlider: THREE.Object3D;
  private readonly fieldBreakerLever: THREE.Group;
  private readonly modeRockerLever: THREE.Group;
  private readonly fieldCoilMats: THREE.MeshStandardMaterial[] = [];
  private readonly runawayLampMat: THREE.MeshStandardMaterial;
  private readonly dcmCanvas: HTMLCanvasElement;
  private readonly dcmTex: THREE.CanvasTexture;

  private targetExploded = false;
  private explodedLerp = 0;
  private rotorOmegaVis = 14;
  private lastKey = '';

  constructor() {
    this.group.name = 'MachinesBench3D';
    this.xfGroup.visible = false;
    this.dcmGroup.visible = false;
    this.group.add(this.xfGroup);
    this.group.add(this.dcmGroup);

    // ═══════════════════════════════════════════════════════════════════════
    // 1. BEEE-07 SINGLE-PHASE TRANSFORMER OC/SC BENCH
    // ═══════════════════════════════════════════════════════════════════════
    const addXfPost = (x: number, y: number, z: number, color: number, term: TerminalRef, label: string) => {
      const p = makeBindingPost(color);
      p.position.set(x, y, z);
      tagPick(p, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(p);
      this.xfGroup.add(p);
      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0, 0.17);
      p.add(anchor);
      this.xfTerminals.set(term, { anchor, normal: new THREE.Vector3(0, 0.25, 1).normalize() });
    };

    const varCenter = new THREE.Vector3(-3.6, 0, -0.25);
    const varBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.65, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x1f2633, roughness: 0.44, metalness: 0.25 }),
    );
    varBody.position.set(varCenter.x, 0.86, varCenter.z);
    varBody.castShadow = true;
    varBody.receiveShadow = true;
    this.xfGroup.add(varBody);
    this.xfObstacles.push({
      id: 'XF_VARIAC_CONSOLE',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(varCenter.x, 0.86, varCenter.z),
        new THREE.Vector3(2.64, 1.7, 1.84),
      ),
      allowTopPass: false,
    });

    this.xfPriCanvas = document.createElement('canvas');
    this.xfPriCanvas.width = 340;
    this.xfPriCanvas.height = 136;
    this.xfPriTex = new THREE.CanvasTexture(this.xfPriCanvas);
    this.xfPriTex.colorSpace = THREE.SRGBColorSpace;
    const priScr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 0.66),
      new THREE.MeshBasicMaterial({ map: this.xfPriTex }),
    );
    priScr.position.set(varCenter.x - 0.34, 1.18, varCenter.z + 0.91);
    this.xfGroup.add(priScr);

    this.variacDial = makeFlutedKnob(0x334155, 0.26, 0.16);
    this.variacDial.position.set(varCenter.x + 0.84, 1.12, varCenter.z + 0.91);
    this.xfGroup.add(this.variacDial);

    addXfPost(varCenter.x - 0.55, 0.34, varCenter.z + 0.91, 0xef4444, 'XF:VAR_P1', 'Variac Output P1');
    addXfPost(varCenter.x + 0.35, 0.34, varCenter.z + 0.91, 0x111827, 'XF:VAR_P2', 'Variac Neutral P2');

    const coreMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.38 });
    const priCopperMat = new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: 0.55, roughness: 0.32 });
    const secCopperMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4, metalness: 0.2 });

    const xfPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.28, 1.65),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }),
    );
    xfPlinth.position.set(0.1, 0.16, 0.05);
    xfPlinth.castShadow = true;
    xfPlinth.receiveShadow = true;
    this.xfGroup.add(xfPlinth);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.26, 0.62), coreMat);
    frameTop.position.set(0.1, 1.56, 0.05);
    this.xfGroup.add(frameTop);
    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.24, 0.62), coreMat);
    frameBot.position.set(0.1, 0.42, 0.05);
    this.xfGroup.add(frameBot);
    for (const lx of [-0.62, 0.1, 0.82]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.0, 0.58), coreMat);
      leg.position.set(lx, 0.98, 0.05);
      leg.castShadow = true;
      this.xfGroup.add(leg);
    }

    const priBobbin = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.78), priCopperMat);
    priBobbin.position.set(-0.26, 0.98, 0.05);
    this.xfGroup.add(priBobbin);
    const secBobbin = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.78), secCopperMat);
    secBobbin.position.set(0.46, 0.98, 0.05);
    this.xfGroup.add(secBobbin);

    this.xfObstacles.push({
      id: 'XF_POWER_CORE',
      box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0.1, 0.86, 0.05), new THREE.Vector3(2.34, 1.7, 1.68)),
      allowTopPass: true,
    });

    addXfPost(-0.68, 0.22, 0.88, 0xef4444, 'XF:PRI_H1', 'Primary Winding H1');
    addXfPost(-0.22, 0.22, 0.88, 0x111827, 'XF:PRI_H2', 'Primary Winding H2');
    addXfPost(0.35, 0.22, 0.88, 0x38bdf8, 'XF:SEC_X1', 'Secondary Winding X1');
    addXfPost(0.82, 0.22, 0.88, 0x111827, 'XF:SEC_X2', 'Secondary Winding X2');

    const secCenter = new THREE.Vector3(3.85, 0, -0.15);
    const secBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.65, 1.55, 1.65),
      new THREE.MeshStandardMaterial({ color: 0x202734, roughness: 0.45, metalness: 0.22 }),
    );
    secBody.position.set(secCenter.x, 0.82, secCenter.z);
    secBody.castShadow = true;
    secBody.receiveShadow = true;
    this.xfGroup.add(secBody);
    this.xfObstacles.push({
      id: 'XF_LOAD_BANK',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(secCenter.x, 0.82, secCenter.z),
        new THREE.Vector3(2.7, 1.6, 1.7),
      ),
      allowTopPass: false,
    });

    this.xfSecCanvas = document.createElement('canvas');
    this.xfSecCanvas.width = 340;
    this.xfSecCanvas.height = 136;
    this.xfSecTex = new THREE.CanvasTexture(this.xfSecCanvas);
    this.xfSecTex.colorSpace = THREE.SRGBColorSpace;
    const secScr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.85, 0.72),
      new THREE.MeshBasicMaterial({ map: this.xfSecTex }),
    );
    secScr.position.set(secCenter.x - 0.25, 1.08, secCenter.z + 0.835);
    this.xfGroup.add(secScr);

    this.modeDial = makeFlutedKnob(0x0ea5e9, 0.16, 0.13);
    this.modeDial.position.set(secCenter.x + 0.94, 1.05, secCenter.z + 0.835);
    tagPick(this.modeDial, { kind: 'xf-mode-cycle' }, 'Cycle Test Mode: OC -> SC -> LOAD (Click)');
    this.interactiveObjects.push(this.modeDial);
    this.xfGroup.add(this.modeDial);

    this.loadGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.05,
    });
    const loadBar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.95, 16), this.loadGlowMat);
    loadBar.rotation.z = Math.PI / 2;
    loadBar.position.set(secCenter.x, 1.68, secCenter.z);
    this.xfGroup.add(loadBar);

    addXfPost(secCenter.x - 0.45, 0.34, secCenter.z + 0.835, 0x38bdf8, 'XF:LOAD_A', 'Secondary Load A');
    addXfPost(secCenter.x + 0.45, 0.34, secCenter.z + 0.835, 0x111827, 'XF:LOAD_B', 'Secondary Load B');

    // ═══════════════════════════════════════════════════════════════════════
    // 2. BEEE-08 DISTINCT INDUSTRIAL DC MOTOR vs M-G DC GENERATOR BENCH
    // ═══════════════════════════════════════════════════════════════════════
    const dcmConsolePos = new THREE.Vector3(-3.85, 0, -0.2);
    const dcmBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.75, 1.72, 1.72),
      new THREE.MeshStandardMaterial({ color: 0x1e2531, roughness: 0.44, metalness: 0.26 }),
    );
    dcmBody.position.set(dcmConsolePos.x, 0.88, dcmConsolePos.z);
    dcmBody.castShadow = true;
    dcmBody.receiveShadow = true;
    this.dcmGroup.add(dcmBody);
    this.dcmObstacles.push({
      id: 'DCM_STARTER_CONSOLE',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(dcmConsolePos.x, 0.88, dcmConsolePos.z),
        new THREE.Vector3(2.8, 1.78, 1.78),
      ),
      allowTopPass: false,
    });

    this.dcmCanvas = document.createElement('canvas');
    this.dcmCanvas.width = 400;
    this.dcmCanvas.height = 152;
    this.dcmTex = new THREE.CanvasTexture(this.dcmCanvas);
    this.dcmTex.colorSpace = THREE.SRGBColorSpace;
    const dcmScr = new THREE.Mesh(
      new THREE.PlaneGeometry(2.05, 0.78),
      new THREE.MeshBasicMaterial({ map: this.dcmTex }),
    );
    dcmScr.position.set(dcmConsolePos.x - 0.2, 1.24, dcmConsolePos.z + 0.868);
    this.dcmGroup.add(dcmScr);

    this.dcmSupplyDial = makeFlutedKnob(0x334155, 0.19, 0.14);
    this.dcmSupplyDial.position.set(dcmConsolePos.x + 1.04, 1.22, dcmConsolePos.z + 0.868);
    this.dcmGroup.add(this.dcmSupplyDial);

    this.fieldBreakerLever = new THREE.Group();
    this.fieldBreakerLever.position.set(dcmConsolePos.x - 0.72, 0.56, dcmConsolePos.z + 0.868);
    const leverBase = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.08), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    this.fieldBreakerLever.add(leverBase);
    const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.22), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    handleBar.position.z = 0.1;
    this.fieldBreakerLever.add(handleBar);
    tagPick(this.fieldBreakerLever, { kind: 'dcm-field-fault' }, 'Field Knife Switch (Danger: Open-Field Runaway!)');
    this.interactiveObjects.push(this.fieldBreakerLever);
    this.dcmGroup.add(this.fieldBreakerLever);

    // Clickable MOTOR <-> GENERATOR bench toggle switch on control panel
    this.modeRockerLever = new THREE.Group();
    this.modeRockerLever.position.set(dcmConsolePos.x - 0.05, 0.56, dcmConsolePos.z + 0.868);
    const rockerBase = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.08), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    this.modeRockerLever.add(rockerBase);
    const rockerKey = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.2), new THREE.MeshStandardMaterial({ color: 0x10b981 }));
    rockerKey.position.z = 0.1;
    this.modeRockerLever.add(rockerKey);
    tagPick(this.modeRockerLever, { kind: 'dcm-mode-toggle' }, 'Switch Rig: DC Motor <-> Coupled DC Generator');
    this.interactiveObjects.push(this.modeRockerLever);
    this.dcmGroup.add(this.modeRockerLever);

    this.runawayLampMat = new THREE.MeshStandardMaterial({
      color: 0xff2b4a,
      emissive: 0xff2b4a,
      emissiveIntensity: 0.08,
    });
    const runawayLamp = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 14), this.runawayLampMat);
    runawayLamp.position.set(dcmConsolePos.x + 0.62, 0.56, dcmConsolePos.z + 0.88);
    this.dcmGroup.add(runawayLamp);

    // Top-mounted Tubular Ceramic Field Rheostat (slides physically with fieldRheostatOhms)
    const rheoTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 1.9, 16),
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.45, roughness: 0.45 }),
    );
    rheoTube.rotation.z = Math.PI / 2;
    rheoTube.position.set(dcmConsolePos.x, 1.92, dcmConsolePos.z);
    this.dcmGroup.add(rheoTube);
    for (const sx of [-0.98, 0.98]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.26), new THREE.MeshStandardMaterial({ color: 0x111827 }));
      bracket.position.set(dcmConsolePos.x + sx, 1.82, dcmConsolePos.z);
      this.dcmGroup.add(bracket);
    }
    this.fieldRheoSlider = new THREE.Group();
    const wiperGrip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.36), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.72, roughness: 0.28 }));
    this.fieldRheoSlider.add(wiperGrip);
    this.fieldRheoSlider.position.set(dcmConsolePos.x - 0.75, 2.04, dcmConsolePos.z);
    this.dcmGroup.add(this.fieldRheoSlider);

    // -----------------------------------------------------------------------
    // 2a. MOTOR RIG: Solid Cobalt-Teal TEFC DC Shunt Motor + Prony Brake Stand
    // -----------------------------------------------------------------------
    this.dcmGroup.add(this.dcMotorAssembly);
    const mX = 1.45;
    const mZ = 0.05;
    const axisY = 1.18;

    const motorBed = new THREE.Mesh(
      new THREE.BoxGeometry(4.9, 0.24, 2.35),
      new THREE.MeshStandardMaterial({ color: 0x26303d, roughness: 0.5, metalness: 0.4 }),
    );
    motorBed.position.set(mX + 0.35, 0.12, mZ);
    motorBed.castShadow = true;
    motorBed.receiveShadow = true;
    this.dcMotorAssembly.add(motorBed);

    // Heavy cast blue/teal DC motor stator frame (closed lower + side housing, open top cutout bay!)
    const motorFrameMat = new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      metalness: 0.42,
      roughness: 0.38,
    });
    const castFeetMat = new THREE.MeshStandardMaterial({ color: 0x0c5970, metalness: 0.48, roughness: 0.42 });
    const endBellMat = new THREE.MeshStandardMaterial({ color: 0x164e63, metalness: 0.55, roughness: 0.38 });

    // Lower thick-walled solid cast stator yoke + cooling ribs + bolted feet
    const motorBarrel = new THREE.Mesh(
      makeThickArcShell(0.84, 1.04, 2.24, 24, false),
      motorFrameMat,
    );
    motorBarrel.position.set(mX - 0.18, axisY, mZ);
    motorBarrel.castShadow = true;
    this.dcMotorAssembly.add(motorBarrel);

    // Machined split joint lip flange along left/right Y=axisY split plane
    for (const fz of [-0.96, 0.96]) {
      const jointFlange = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.2), castFeetMat);
      jointFlange.position.set(mX - 0.18, axisY - 0.03, mZ + fz);
      this.dcMotorAssembly.add(jointFlange);
    }

    for (const fz of [-0.88, 0.88]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.24, 0.34), castFeetMat);
      foot.position.set(mX - 0.18, 0.34, mZ + fz);
      foot.castShadow = true;
      this.dcMotorAssembly.add(foot);
    }

    // Precision Cast Front & Rear End-Shields (slide axially outward when Exploded Cut-Out is active!)
    const buildMotorBell = (bellGroup: THREE.Group, baseX: number, capOffset: number) => {
      bellGroup.position.set(baseX, axisY, mZ);
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.04, 0.16, 28), endBellMat);
      dish.rotation.z = Math.PI / 2;
      dish.castShadow = true;
      bellGroup.add(dish);

      const boreCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 0.22, 16),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.3 }),
      );
      boreCollar.rotation.z = Math.PI / 2;
      boreCollar.position.x = capOffset;
      bellGroup.add(boreCollar);

      tagPick(bellGroup, { kind: 'dcm-explode' }, 'Click End Bell / Yoke to Explode / Assemble Cut-Out');
      this.interactiveObjects.push(bellGroup);
      this.dcMotorAssembly.add(bellGroup);
    };
    buildMotorBell(this.motorFrontBell, mX - 1.32, -0.1);
    buildMotorBell(this.motorRearBell, mX + 0.96, 0.1);

    // 4 Salient Laminated Field Poles + Wound Copper Shunt Coils bolted cleanly to inner stator bore
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.68, roughness: 0.35 });
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const r = 0.74;
      const py = axisY + Math.sin(ang) * r;
      const pz = mZ + Math.cos(ang) * r;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.18, 0.22), poleMat);
      pole.position.set(mX - 0.32, py, pz);
      pole.rotation.x = ang;
      this.dcMotorAssembly.add(pole);

      const cMat = new THREE.MeshStandardMaterial({
        color: 0xb45309,
        emissive: 0xd97706,
        emissiveIntensity: 0.2,
        metalness: 0.48,
        roughness: 0.32,
      });
      this.fieldCoilMats.push(cMat);
      const coil = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.28), cMat);
      coil.position.set(mX - 0.32, py, pz);
      coil.rotation.x = ang;
      this.dcMotorAssembly.add(coil);
    }

    // CAD alignment rails shown ONLY when upper stator yoke explodes upward (clean industrial flange bolts when closed)
    const guideMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
    this.motorGuides.visible = false;
    this.dcMotorAssembly.add(this.motorGuides);
    for (const gx of [-1.06, 0.7]) {
      for (const gz of [-0.95, 0.95]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 8), guideMat);
        rod.position.set(mX + gx, axisY + 0.54, mZ + gz);
        this.motorGuides.add(rod);
      }
    }

    // Motor Rotating Rotor + Laminated Core + 14 Slot Bars + Cooling Fan + 16-Bar Commutator
    this.motorRotorGroup.position.set(mX, axisY, mZ);
    this.dcMotorAssembly.add(this.motorRotorGroup);

    const motorShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 4.75, 16),
      new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.86, roughness: 0.2 }),
    );
    motorShaft.rotation.z = Math.PI / 2;
    motorShaft.position.x = -0.02;
    this.motorRotorGroup.add(motorShaft);

    buildDetailedArmature(this.motorRotorGroup, {
      coreRadius: 0.5,
      coreLength: 1.18,
      coreX: -0.34,
      commX: 0.52,
      commRadius: 0.25,
      commLength: 0.34,
      fanX: -1.04,
    });

    // Stationary Carbon Brushes contacting commutator cleanly
    for (const side of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.13), new THREE.MeshStandardMaterial({ color: 0x111827 }));
      br.position.set(mX + 0.52, axisY + side * 0.31, mZ);
      this.dcMotorAssembly.add(br);
      const hld = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.17), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.78 }));
      hld.position.set(mX + 0.52, axisY + side * 0.42, mZ);
      this.dcMotorAssembly.add(hld);
    }

    // Cast Flanged Prony Brake Drum + Front Belt Dynamometer Gantry on Motor Shaft End (x = mX + 1.85)
    const pronyX = mX + 1.82;
    const pronyDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 0.34, 24),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.75, roughness: 0.28 }),
    );
    pronyDrum.rotation.z = Math.PI / 2;
    pronyDrum.position.set(1.82, 0, 0);
    this.motorRotorGroup.add(pronyDrum);

    const beltArc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.61, 0.61, 0.3, 24, 1, true, Math.PI * 0.5, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x78350f, side: THREE.DoubleSide, roughness: 0.75 }),
    );
    beltArc.rotation.z = Math.PI / 2;
    beltArc.position.set(pronyX, axisY, mZ);
    this.dcMotorAssembly.add(beltArc);

    // Overhead Spring-Balance Dynamometer Arch Stand with S1/S2 Spring Tension Pointers
    const archMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.55, roughness: 0.4 });
    for (const sz of [-0.62, 0.62]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 0.12), archMat);
      col.position.set(pronyX, 1.38, mZ + sz);
      this.dcMotorAssembly.add(col);
    }
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 1.48), archMat);
    crossBar.position.set(pronyX, 2.55, mZ);
    this.dcMotorAssembly.add(crossBar);

    const makeSpringBalance = (zOff: number) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.18), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4 }));
      body.position.y = -0.28;
      g.add(body);
      const ptr = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.2), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
      ptr.position.y = -0.28;
      g.add(ptr);
      g.position.set(pronyX, 2.48, mZ + zOff);
      this.dcMotorAssembly.add(g);
      return ptr;
    };
    this.motorBrakeScaleLeft = makeSpringBalance(-0.42);
    this.motorBrakeScaleRight = makeSpringBalance(0.42);

    // 3-Point Faceplate Starter Box standing beside motor bedplate
    const starterBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.85, 0.78),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 }),
    );
    starterBox.position.set(mX - 1.75, 0.65, mZ + 0.72);
    this.dcMotorAssembly.add(starterBox);
    this.motorStarterArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.48, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8 }),
    );
    this.motorStarterArm.position.set(mX - 1.75, 0.75, mZ + 1.12);
    this.dcMotorAssembly.add(this.motorStarterArm);

    // Removable Solid Upper Cast Yoke Half with Bolted Flange, Lifting Eyebolt & Terminal Box
    this.motorCutoutCover.position.set(mX - 0.18, axisY, mZ);
    const upperArch = new THREE.Mesh(
      makeThickArcShell(0.84, 1.05, 2.24, 24, true),
      motorFrameMat,
    );
    upperArch.castShadow = true;
    this.motorCutoutCover.add(upperArch);

    for (const fz of [-0.96, 0.96]) {
      const upperFlange = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.2), castFeetMat);
      upperFlange.position.set(0, 0.03, fz);
      this.motorCutoutCover.add(upperFlange);
    }
    const termBoss = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.58), castFeetMat);
    termBoss.position.set(-0.15, 1.02, 0);
    this.motorCutoutCover.add(termBoss);
    const terminalBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.52), endBellMat);
    terminalBox.position.set(-0.15, 1.18, 0);
    this.motorCutoutCover.add(terminalBox);
    const eyebolt = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.028, 8, 16),
      guideMat,
    );
    eyebolt.position.set(0.65, 1.15, 0);
    this.motorCutoutCover.add(eyebolt);
    tagPick(this.motorCutoutCover, { kind: 'dcm-explode' }, 'Click Stator Cowl to Explode / Assemble Cut-Out');
    this.interactiveObjects.push(this.motorCutoutCover);
    this.dcMotorAssembly.add(this.motorCutoutCover);

    // -----------------------------------------------------------------------
    // 2b. GENERATOR RIG: Dual-Unit Coupled Prime-Mover M-G Set + Lamp Load Rack
    // -----------------------------------------------------------------------
    this.dcmGroup.add(this.dcGeneratorAssembly);
    const gBaseX = 1.65;
    const gZ = 0.05;
    const genAxisY = 1.08;

    const mgBedplate = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.22, 2.25),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.48 }),
    );
    mgBedplate.position.set(gBaseX, 0.11, gZ);
    mgBedplate.castShadow = true;
    mgBedplate.receiveShadow = true;
    this.dcGeneratorAssembly.add(mgBedplate);

    // Left Unit of M-G Set: Slate-Blue 3-Phase Induction Prime Mover Motor
    const pmMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, metalness: 0.42, roughness: 0.4 });
    const pmFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.65, 24), pmMat);
    pmFrame.rotation.z = Math.PI / 2;
    pmFrame.position.set(gBaseX - 1.55, genAxisY, gZ);
    pmFrame.castShadow = true;
    this.dcGeneratorAssembly.add(pmFrame);

    for (let r = -2; r <= 2; r++) {
      const fin = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.03, 8, 24), pmMat);
      fin.rotation.y = Math.PI / 2;
      fin.position.set(gBaseX - 1.55 + r * 0.26, genAxisY, gZ);
      this.dcGeneratorAssembly.add(fin);
    }

    // Center Safety-Yellow Mesh Coupling Guard bridging Prime Mover -> DC Generator
    const coupGuard = new THREE.Mesh(
      makeThickArcShell(0.32, 0.41, 0.62, 16, true),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }),
    );
    coupGuard.position.set(gBaseX - 0.32, genAxisY, gZ);
    this.dcGeneratorAssembly.add(coupGuard);

    // Right Unit of M-G Set: Solid Thick-Walled Octagonal DC Shunt Generator
    const genFrameMat = new THREE.MeshStandardMaterial({ color: 0x15803d, metalness: 0.36, roughness: 0.42 });
    const genShieldMat = new THREE.MeshStandardMaterial({ color: 0x166534, metalness: 0.5, roughness: 0.38 });
    const genCenterX = gBaseX + 1.05;

    const genYokeLower = new THREE.Mesh(
      makeThickOctagonSplit(0.72, 0.9, 1.62, false),
      genFrameMat,
    );
    genYokeLower.position.set(genCenterX, genAxisY, gZ);
    genYokeLower.castShadow = true;
    this.dcGeneratorAssembly.add(genYokeLower);

    for (const fz of [-0.82, 0.82]) {
      const genFlange = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.055, 0.16), genShieldMat);
      genFlange.position.set(genCenterX, genAxisY - 0.025, gZ + fz);
      this.dcGeneratorAssembly.add(genFlange);
    }

    // Generator End-Shields (slide axially outward along extended shaft when Exploded Cut-Out is active!)
    const buildGenBell = (bellGroup: THREE.Group, baseX: number, collarSign: number) => {
      bellGroup.position.set(baseX, genAxisY, gZ);
      const genShield = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.88, 0.14, 16), genShieldMat);
      genShield.rotation.z = Math.PI / 2;
      genShield.castShadow = true;
      bellGroup.add(genShield);

      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.24, 0.18, 14),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.3 }),
      );
      collar.rotation.z = Math.PI / 2;
      collar.position.x = collarSign * 0.08;
      bellGroup.add(collar);

      tagPick(bellGroup, { kind: 'dcm-explode' }, 'Click Generator Bell / Yoke to Explode Cut-Out');
      this.interactiveObjects.push(bellGroup);
      this.dcGeneratorAssembly.add(bellGroup);
    };
    buildGenBell(this.genFrontBell, genCenterX - 0.84, -1);
    buildGenBell(this.genRearBell, genCenterX + 0.84, 1);

    // Generator Internal Field Poles + Wound Copper Shunt Field Coils + Guide Dowels
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const r = 0.63;
      const py = genAxisY + Math.sin(ang) * r;
      const pz = gZ + Math.cos(ang) * r;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.15, 0.19), poleMat);
      pole.position.set(genCenterX - 0.14, py, pz);
      pole.rotation.x = ang;
      this.dcGeneratorAssembly.add(pole);

      const cMat = new THREE.MeshStandardMaterial({
        color: 0xb45309,
        emissive: 0xd97706,
        emissiveIntensity: 0.2,
        metalness: 0.48,
        roughness: 0.32,
      });
      this.fieldCoilMats.push(cMat);
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.19, 0.24), cMat);
      coil.position.set(genCenterX - 0.14, py, pz);
      coil.rotation.x = ang;
      this.dcGeneratorAssembly.add(coil);
    }

    this.genGuides.visible = false;
    this.dcGeneratorAssembly.add(this.genGuides);
    for (const gx of [-0.72, 0.72]) {
      for (const gz of [-0.82, 0.82]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.08, 8), guideMat);
        rod.position.set(genCenterX + gx, genAxisY + 0.5, gZ + gz);
        this.genGuides.add(rod);
      }
    }

    // Prime-Mover-to-Generator Rotating Shaft, Slotted Laminated Armature Core, Cooling Fan & 16-Bar Commutator
    this.genRotorGroup.position.set(gBaseX, genAxisY, gZ);
    this.dcGeneratorAssembly.add(this.genRotorGroup);
    const mgShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 4.95, 16),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 }),
    );
    mgShaft.rotation.z = Math.PI / 2;
    mgShaft.position.set(0.15, 0, 0);
    this.genRotorGroup.add(mgShaft);

    buildDetailedArmature(this.genRotorGroup, {
      coreRadius: 0.43,
      coreLength: 0.86,
      coreX: 0.88,
      commX: 1.56,
      commRadius: 0.22,
      commLength: 0.3,
      fanX: 0.32,
    });

    // Generator Stationary Brush Rigging on Commutator
    for (const side of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.12), new THREE.MeshStandardMaterial({ color: 0x111827 }));
      br.position.set(gBaseX + 1.56, genAxisY + side * 0.27, gZ);
      this.dcGeneratorAssembly.add(br);
      const hld = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.15), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.78 }));
      hld.position.set(gBaseX + 1.56, genAxisY + side * 0.37, gZ);
      this.dcGeneratorAssembly.add(hld);
    }

    // Removable Solid Upper Octagonal Generator Hood + Cast Mounting Boss + 6-Post Bakelite Terminal Panel
    this.genCutoutCover.position.set(genCenterX, genAxisY, gZ);
    const genHood = new THREE.Mesh(
      makeThickOctagonSplit(0.72, 0.91, 1.62, true),
      genFrameMat,
    );
    genHood.castShadow = true;
    this.genCutoutCover.add(genHood);

    for (const fz of [-0.82, 0.82]) {
      const genTopFlange = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.055, 0.16), genShieldMat);
      genTopFlange.position.set(0, 0.025, fz);
      this.genCutoutCover.add(genTopFlange);
    }

    const genBoss = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.78), genShieldMat);
    genBoss.position.set(0, 0.88, 0);
    this.genCutoutCover.add(genBoss);

    const genTermBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.18, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.45 }),
    );
    genTermBoard.position.set(0, 1.0, 0);
    this.genCutoutCover.add(genTermBoard);
    for (const bx of [-0.25, 0, 0.25]) {
      for (const bz of [-0.18, 0.18]) {
        const wing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8),
          new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.82 }),
        );
        wing.position.set(bx, 1.14, bz);
        this.genCutoutCover.add(wing);
      }
    }

    tagPick(this.genCutoutCover, { kind: 'dcm-explode' }, 'Click Generator Yoke to Inspect Armature / Commutator');
    this.interactiveObjects.push(this.genCutoutCover);
    this.dcGeneratorAssembly.add(this.genCutoutCover);

    // Coupled Front-Right Resistive Bulb Load Box & Sliding Generator Load Rheostat (at z = gZ + 0.95)
    const genLoadRack = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.55, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
    );
    genLoadRack.position.set(gBaseX + 1.8, 0.5, gZ + 1.15);
    this.dcGeneratorAssembly.add(genLoadRack);

    for (let b = 0; b < 4; b++) {
      const bMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.08,
        roughness: 0.2,
      });
      this.genBulbMats.push(bMat);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 14), bMat);
      bulb.position.set(gBaseX + 1.2 + b * 0.4, 0.9, gZ + 1.15);
      this.dcGeneratorAssembly.add(bulb);
    }

    this.genLoadSlider = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.14, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xef4444 }),
    );
    this.genLoadSlider.position.set(gBaseX + 1.5, 0.8, gZ + 1.42);
    this.dcGeneratorAssembly.add(this.genLoadSlider);

    this.dcGeneratorAssembly.visible = false;
  }

  setBenchMode(benchType: string) {
    this.xfGroup.visible = benchType === 'transformer';
    this.dcmGroup.visible = benchType === 'dc_machine';
    this.group.visible = this.xfGroup.visible || this.dcmGroup.visible;
  }

  syncTransformer(cfg: TransformerConfig, res: TransformerBenchResult | null) {
    if (!this.xfGroup.visible) return;
    const vNorm = Math.max(0, Math.min(1, cfg.variacVoltageV / 260));
    this.variacDial.rotation.z = -((-135 + vNorm * 270) * Math.PI) / 180;
    const modeIdx = cfg.mode === 'OC' ? 0 : cfg.mode === 'SC' ? 1 : 2;
    this.modeDial.rotation.z = -((-60 + modeIdx * 60) * Math.PI) / 180;
    this.loadGlowMat.emissiveIntensity =
      cfg.mode === 'LOAD' && res ? Math.min(2.2, 0.08 + res.pOutputW / 400) : 0.04;

    const key = `xf|${cfg.mode}|${cfg.variacVoltageV}|${cfg.loadResistanceOhms}|${res?.v2V.toFixed(1)}|${res?.pInputW.toFixed(1)}|${res?.efficiencyPct.toFixed(1)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    drawOled(
      this.xfPriCanvas,
      `VARIAC · ${cfg.mode} TEST`,
      `V1 = ${(res?.v1V ?? 0).toFixed(1)} V`,
      `I1=${(res?.i1A ?? 0).toFixed(2)}A · W=${(res?.pInputW ?? 0).toFixed(1)}W`,
      '#f59e0b',
    );
    drawOled(
      this.xfSecCanvas,
      cfg.mode === 'LOAD' ? 'LOADED SECONDARY' : `TEST MODE: ${cfg.mode}`,
      `V2 = ${(res?.v2V ?? 0).toFixed(1)} V`,
      cfg.mode === 'LOAD'
        ? `P_out=${(res?.pOutputW ?? 0).toFixed(0)}W · Eff=${(res?.efficiencyPct ?? 0).toFixed(1)}%`
        : cfg.mode === 'OC'
          ? `Core W0=${(res?.pCoreW ?? 0).toFixed(1)}W`
          : `Copper Wsc=${(res?.pCopperW ?? 0).toFixed(1)}W`,
      '#38bdf8',
    );
    this.xfPriTex.needsUpdate = true;
    this.xfSecTex.needsUpdate = true;
  }

  syncDcMachine(cfg: DcMachineConfig, res: DCMachineResult | null) {
    if (!this.dcmGroup.visible) return;
    const isMotor = cfg.mode === 'MOTOR';
    this.dcMotorAssembly.visible = isMotor;
    this.dcGeneratorAssembly.visible = !isMotor;

    this.targetExploded = cfg.explodedCutout;
    const rpm = res?.speedRpm ?? 0;
    this.rotorOmegaVis = Math.min(38, (rpm / 1500) * 12);

    const dialNorm = isMotor ? cfg.supplyVoltageV / 240 : (cfg.primeMoverRpm - 400) / 1600;
    this.dcmSupplyDial.rotation.z = -((-135 + Math.max(0, Math.min(1, dialNorm)) * 270) * Math.PI) / 180;
    this.fieldBreakerLever.rotation.x = cfg.fieldOpenFault ? 0.55 : -0.35;
    this.modeRockerLever.rotation.x = isMotor ? -0.38 : 0.38;

    // Slide tubular rheostat brass handle along X with fieldRheostatOhms (0..300)
    const rfNorm = Math.max(0, Math.min(1, cfg.fieldRheostatOhms / 300));
    this.fieldRheoSlider.position.x = -3.85 - 0.75 + rfNorm * 1.5;

    // Motor starter arm & Prony brake spring pointers react dynamically to Va & loadTorqueNm
    this.motorStarterArm.rotation.z = -((-0.5 + (cfg.supplyVoltageV / 240) * 1.0) * 0.9);
    const torqueShift = Math.max(0, Math.min(1, cfg.loadTorqueNm / 5.0)) * 0.24;
    this.motorBrakeScaleLeft.position.y = -0.18 - torqueShift;
    this.motorBrakeScaleRight.position.y = -0.38 + torqueShift * 0.6;

    // Generator lamp load brightness & load slider react to generatorLoadOhms & terminalVoltageV
    const rlNorm = Math.max(0, Math.min(1, (cfg.generatorLoadOhms - 10) / 140));
    this.genLoadSlider.position.x = 1.65 + 1.05 + rlNorm * 1.4;
    const genPower = !isMotor && res ? (res.terminalVoltageV * res.terminalVoltageV) / Math.max(5, cfg.generatorLoadOhms) : 0;
    for (const bMat of this.genBulbMats) {
      bMat.emissiveIntensity = Math.min(2.2, 0.06 + genPower / 450);
    }

    const fieldIntensity = cfg.fieldOpenFault ? 0.02 : Math.min(1.0, (res?.fieldCurrentA ?? 0) * 0.4);
    for (const m of this.fieldCoilMats) {
      m.emissiveIntensity = fieldIntensity;
    }
    this.runawayLampMat.emissiveIntensity = res?.fieldRunawayWarning ? 2.6 : 0.08;

    const key = [
      'dcm',
      cfg.mode,
      cfg.supplyVoltageV,
      cfg.fieldRheostatOhms,
      cfg.armatureRheostatOhms,
      cfg.loadTorqueNm,
      cfg.fieldOpenFault,
      cfg.explodedCutout,
      cfg.primeMoverRpm,
      cfg.generatorLoadOhms,
      rpm.toFixed(0),
      res?.armatureCurrentA.toFixed(1),
      res?.fieldRunawayWarning,
    ].join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;

    const hazard = Boolean(res?.fieldRunawayWarning);
    drawOled(
      this.dcmCanvas,
      hazard ? 'OVERSPEED RUNAWAY HAZARD!' : isMotor ? 'DC SHUNT MOTOR + PRONY BRAKE' : 'COUPLED M-G SHUNT GENERATOR',
      `${rpm.toFixed(0)} RPM`,
      isMotor
        ? `Va=${cfg.supplyVoltageV}V · T=${cfg.loadTorqueNm.toFixed(1)}Nm · Ia=${(res?.armatureCurrentA ?? 0).toFixed(1)}A`
        : `Vt=${(res?.terminalVoltageV ?? 0).toFixed(1)}V · RL=${cfg.generatorLoadOhms}Ω · If=${(res?.fieldCurrentA ?? 0).toFixed(2)}A`,
      hazard ? '#ff385c' : isMotor ? '#38bdf8' : '#22e56b',
    );
    this.dcmTex.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.dcmGroup.visible) return;
    this.motorRotorGroup.rotation.x += this.rotorOmegaVis * dt;
    this.genRotorGroup.rotation.x += this.rotorOmegaVis * dt;
    const goal = this.targetExploded ? 1 : 0;
    this.explodedLerp += (goal - this.explodedLerp) * Math.min(1, dt * 8);
    // Lift thick upper stator yokes vertically along guide pins & slide front/rear end bells axially along shafts
    const showGuides = this.explodedLerp > 0.04;
    this.motorGuides.visible = showGuides;
    this.genGuides.visible = showGuides;
    this.motorCutoutCover.position.set(1.27, 1.18 + this.explodedLerp * 1.12, 0.05);
    this.motorFrontBell.position.set(0.13 - this.explodedLerp * 0.65, 1.18, 0.05);
    this.motorRearBell.position.set(2.41 + this.explodedLerp * 0.48, 1.18, 0.05);

    this.genCutoutCover.position.set(2.7, 1.08 + this.explodedLerp * 1.04, 0.05);
    this.genFrontBell.position.set(1.86 - this.explodedLerp * 0.22, 1.08, 0.05);
    this.genRearBell.position.set(3.54 + this.explodedLerp * 0.56, 1.08, 0.05);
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

  getTerminalPoses(): Map<TerminalRef, WireTerminalPose> {
    this.group.updateMatrixWorld(true);
    const out = new Map<TerminalRef, WireTerminalPose>();
    if (!this.xfGroup.visible) return out;
    this.xfTerminals.forEach(({ anchor, normal }, term) => {
      out.set(term, {
        position: anchor.getWorldPosition(new THREE.Vector3()),
        normal,
        isBreadboard: false,
      });
    });
    return out;
  }

  getObstacles(): ChassisObstacle[] {
    if (this.xfGroup.visible) return this.xfObstacles;
    if (this.dcmGroup.visible) return this.dcmObstacles;
    return [];
  }

  dispose() {
    this.xfPriTex.dispose();
    this.xfSecTex.dispose();
    this.dcmTex.dispose();
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
  }
}
