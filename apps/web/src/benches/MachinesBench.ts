import * as THREE from 'three';
import type { DCMachineResult, TerminalRef, TransformerBenchResult } from '@techne/engine';
import type { DcMachineConfig, TransformerConfig } from '../data/experiments.js';
import type { ChassisObstacle, WireTerminalPose } from '../scene/wireRouter.js';

export type MachinesPickAction =
  | { kind: 'xf-mode-cycle' }
  | { kind: 'dcm-explode' }
  | { kind: 'dcm-field-fault' }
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
 * Modular electrical machines benches:
 * - BEEE-07: Single-Phase Variac, Laminated Transformer Core, Wattmeter & Load Bank
 * - BEEE-08: Explodable 3D DC Motor/Generator Cut-Out + Starter & Field Rheostat Console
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

  // DC Machine Cut-Out dynamic visuals
  private readonly rotorGroup = new THREE.Group();
  private readonly yokeShellGroup = new THREE.Group();
  private readonly dcmSupplyDial: THREE.Object3D;
  private readonly fieldBreakerLever: THREE.Group;
  private readonly fieldCoilMats: THREE.MeshStandardMaterial[] = [];
  private readonly runawayLampMat: THREE.MeshStandardMaterial;
  private readonly dcmCanvas: HTMLCanvasElement;
  private readonly dcmTex: THREE.CanvasTexture;

  private targetExploded = true;
  private explodedLerp = 1;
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

    // 1a. Left Variac Autotransformer + Primary Wattmeter Console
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

    // 1b. Center Exposed-Core 230V/115V 1kVA Transformer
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

    // 1c. Right Secondary Meter & Load Bank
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
    // 2. BEEE-08 EXPLODABLE 3D DC MOTOR / GENERATOR CUT-OUT BENCH
    // ═══════════════════════════════════════════════════════════════════════
    const dcmConsolePos = new THREE.Vector3(-3.55, 0, -0.25);
    const dcmBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.85, 1.85, 1.75),
      new THREE.MeshStandardMaterial({ color: 0x1e2531, roughness: 0.44, metalness: 0.26 }),
    );
    dcmBody.position.set(dcmConsolePos.x, 0.96, dcmConsolePos.z);
    dcmBody.castShadow = true;
    dcmBody.receiveShadow = true;
    this.dcmGroup.add(dcmBody);
    this.dcmObstacles.push({
      id: 'DCM_STARTER_CONSOLE',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(dcmConsolePos.x, 0.96, dcmConsolePos.z),
        new THREE.Vector3(2.9, 1.9, 1.8),
      ),
      allowTopPass: false,
    });

    this.dcmCanvas = document.createElement('canvas');
    this.dcmCanvas.width = 380;
    this.dcmCanvas.height = 148;
    this.dcmTex = new THREE.CanvasTexture(this.dcmCanvas);
    this.dcmTex.colorSpace = THREE.SRGBColorSpace;
    const dcmScr = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.82),
      new THREE.MeshBasicMaterial({ map: this.dcmTex }),
    );
    dcmScr.position.set(dcmConsolePos.x - 0.2, 1.3, dcmConsolePos.z + 0.885);
    this.dcmGroup.add(dcmScr);

    this.dcmSupplyDial = makeFlutedKnob(0x334155, 0.2, 0.14);
    this.dcmSupplyDial.position.set(dcmConsolePos.x + 1.05, 1.3, dcmConsolePos.z + 0.885);
    this.dcmGroup.add(this.dcmSupplyDial);

    this.fieldBreakerLever = new THREE.Group();
    this.fieldBreakerLever.position.set(dcmConsolePos.x - 0.55, 0.58, dcmConsolePos.z + 0.885);
    const leverBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.26, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x0f172a }),
    );
    this.fieldBreakerLever.add(leverBase);
    const handleBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.08, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xdc2626 }),
    );
    handleBar.position.z = 0.1;
    this.fieldBreakerLever.add(handleBar);
    tagPick(this.fieldBreakerLever, { kind: 'dcm-field-fault' }, 'Toggle Field Circuit (Danger: Open-Field Runaway!)');
    this.interactiveObjects.push(this.fieldBreakerLever);
    this.dcmGroup.add(this.fieldBreakerLever);

    this.runawayLampMat = new THREE.MeshStandardMaterial({
      color: 0xff2b4a,
      emissive: 0xff2b4a,
      emissiveIntensity: 0.08,
    });
    const runawayLamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), this.runawayLampMat);
    runawayLamp.position.set(dcmConsolePos.x + 0.3, 0.58, dcmConsolePos.z + 0.9);
    this.dcmGroup.add(runawayLamp);

    // 2b. Right: Explodable 3D DC Machine Cut-Out (Cast Yoke + Stator Poles + Rotor + Copper Commutator + Brushes)
    const machOrigin = new THREE.Vector3(1.65, 0, 0.05);
    const machPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.28, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x2a323f, roughness: 0.5, metalness: 0.35 }),
    );
    machPlinth.position.set(machOrigin.x, 0.16, machOrigin.z);
    machPlinth.castShadow = true;
    machPlinth.receiveShadow = true;
    this.dcmGroup.add(machPlinth);

    const lowerCradle = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.06, 2.4, 24, 1, true, -Math.PI * 0.9, Math.PI * 0.8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, side: THREE.DoubleSide, metalness: 0.45, roughness: 0.45 }),
    );
    lowerCradle.rotation.z = Math.PI / 2;
    lowerCradle.position.set(machOrigin.x, 1.18, machOrigin.z);
    this.dcmGroup.add(lowerCradle);

    // 4 Stator Field Poles + Copper Excitation Coils inside frame
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.68, roughness: 0.38 });
    const poleAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    for (const ang of poleAngles) {
      const r = 0.82;
      const py = 1.18 + Math.sin(ang) * r;
      const pz = machOrigin.z + Math.cos(ang) * r;

      const poleCore = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.22), poleMat);
      poleCore.position.set(machOrigin.x - 0.32, py, pz);
      poleCore.rotation.x = ang;
      this.dcmGroup.add(poleCore);

      const coilMat = new THREE.MeshStandardMaterial({
        color: 0xb45309,
        emissive: 0xd97706,
        emissiveIntensity: 0.2,
        metalness: 0.45,
        roughness: 0.35,
      });
      this.fieldCoilMats.push(coilMat);
      const fieldCoil = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.28, 0.28), coilMat);
      fieldCoil.position.set(machOrigin.x - 0.32, py, pz);
      fieldCoil.rotation.x = ang;
      this.dcmGroup.add(fieldCoil);
    }

    // Stationary Carbon Brush Rig at X = machOrigin.x + 0.82 (riding on commutator!)
    const brushMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.65 });
    const holderMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.75, roughness: 0.3 });
    for (const side of [-1, 1]) {
      const brush = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.14), brushMat);
      brush.position.set(machOrigin.x + 0.82, 1.18 + side * 0.4, machOrigin.z);
      this.dcmGroup.add(brush);
      const holder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.2), holderMat);
      holder.position.set(machOrigin.x + 0.82, 1.18 + side * 0.54, machOrigin.z);
      this.dcmGroup.add(holder);
    }

    // Rotating Rotor Assembly: Shaft + Laminated Armature + 12 Windings + 12 Commutator Segments + Cooling Fan!
    this.rotorGroup.position.set(machOrigin.x, 1.18, machOrigin.z);
    this.dcmGroup.add(this.rotorGroup);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 3.6, 16),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }),
    );
    shaft.rotation.z = Math.PI / 2;
    this.rotorGroup.add(shaft);

    const armCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.56, 1.45, 24),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.68, roughness: 0.36 }),
    );
    armCore.rotation.z = Math.PI / 2;
    armCore.position.x = -0.32;
    armCore.castShadow = true;
    this.rotorGroup.add(armCore);

    const armWindingMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.6, roughness: 0.28 });
    for (let s = 0; s < 12; s++) {
      const theta = (s / 12) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.06), armWindingMat);
      bar.position.set(-0.32, Math.sin(theta) * 0.56, Math.cos(theta) * 0.56);
      bar.rotation.x = theta;
      this.rotorGroup.add(bar);

      // 12 Insulated Copper Commutator Segments at x = +0.82
      const commMat = new THREE.MeshStandardMaterial({
        color: s % 2 === 0 ? 0xf59e0b : 0xb45309,
        metalness: 0.78,
        roughness: 0.22,
      });
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.075, 0.11), commMat);
      seg.position.set(0.82, Math.sin(theta) * 0.29, Math.cos(theta) * 0.29);
      seg.rotation.x = -theta;
      this.rotorGroup.add(seg);
    }

    // Slotted Cooling Fan Blades on Left End (makes RPM visibly intuitive!)
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2;
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.55, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55 }),
      );
      blade.position.set(-1.35, Math.sin(ang) * 0.28, Math.cos(ang) * 0.28);
      blade.rotation.x = -ang;
      this.rotorGroup.add(blade);
    }

    // Explodable Upper Stator Yoke Shell (slides up & back when Explode Cut-Out enabled!)
    this.yokeShellGroup.position.set(machOrigin.x, 1.18, machOrigin.z);
    const upperShell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.08, 1.08, 2.45, 28, 1, true, Math.PI * 0.1, Math.PI * 0.8),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, side: THREE.DoubleSide, metalness: 0.35, roughness: 0.42 }),
    );
    upperShell.rotation.z = Math.PI / 2;
    this.yokeShellGroup.add(upperShell);

    const terminalHood = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.32, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
    );
    terminalHood.position.set(0, 1.16, 0);
    this.yokeShellGroup.add(terminalHood);

    tagPick(this.yokeShellGroup, { kind: 'dcm-explode' }, 'Click Stator Shell to Explode / Assemble Cut-Out');
    this.interactiveObjects.push(this.yokeShellGroup);
    this.dcmGroup.add(this.yokeShellGroup);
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
    this.targetExploded = cfg.explodedCutout;
    const rpm = res?.speedRpm ?? 0;
    this.rotorOmegaVis = Math.min(38, (rpm / 1500) * 12);

    const vNorm = Math.max(0, Math.min(1, cfg.supplyVoltageV / 240));
    this.dcmSupplyDial.rotation.z = -((-135 + vNorm * 270) * Math.PI) / 180;
    this.fieldBreakerLever.rotation.x = cfg.fieldOpenFault ? 0.55 : -0.35;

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
      hazard ? 'OVERSPEED RUNAWAY HAZARD!' : `DC ${cfg.mode} · SHUNT`,
      `${rpm.toFixed(0)} RPM`,
      cfg.mode === 'MOTOR'
        ? `Va=${cfg.supplyVoltageV}V · If=${(res?.fieldCurrentA ?? 0).toFixed(2)}A · Ia=${(res?.armatureCurrentA ?? 0).toFixed(1)}A`
        : `Vt=${(res?.terminalVoltageV ?? 0).toFixed(1)}V · RL=${cfg.generatorLoadOhms}Ω · If=${(res?.fieldCurrentA ?? 0).toFixed(2)}A`,
      hazard ? '#ff385c' : '#22e56b',
    );
    this.dcmTex.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.dcmGroup.visible) return;
    this.rotorGroup.rotation.x += this.rotorOmegaVis * dt;
    const goal = this.targetExploded ? 1 : 0;
    this.explodedLerp += (goal - this.explodedLerp) * Math.min(1, dt * 8);
    this.yokeShellGroup.position.set(1.65, 1.18 + this.explodedLerp * 1.45, 0.05 - this.explodedLerp * 0.85);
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
  }
}
