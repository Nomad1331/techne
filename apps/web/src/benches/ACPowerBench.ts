import * as THREE from 'three';
import type { ThreePhaseResult, ACPhasorSolution, TerminalRef } from '@techne/engine';
import type { AcRlcConfig, ThreePhaseConfig } from '../data/experiments.js';
import type { ChassisObstacle, WireTerminalPose } from '../scene/wireRouter.js';

export type AcBenchPickAction =
  | { kind: 'rlc-dial'; element: 'R' | 'L' | 'C' }
  | { kind: '3p-breaker'; line: 'R' | 'Y' | 'B' | 'N' }
  | { kind: 'terminal'; terminal: TerminalRef };

function makeFlutedKnob(color: number, radius = 0.14, depth = 0.13): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.9, radius, depth, 18),
    new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.15 }),
  );
  body.rotation.x = Math.PI / 2;
  body.position.z = depth * 0.5;
  body.castShadow = true;
  g.add(body);

  const marker = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, radius * 0.86, 0.025),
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

function tagPick(obj: THREE.Object3D, action: AcBenchPickAction, label: string) {
  obj.traverse((child) => {
    child.userData.acAction = action;
    child.userData.hoverLabel = label;
  });
}

function drawScreen(
  canvas: HTMLCanvasElement,
  title: string,
  line1: string,
  line2: string,
  accent: string,
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#071117';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(title, 14, 30);

  ctx.fillStyle = accent;
  ctx.font = '700 30px "IBM Plex Mono", monospace';
  ctx.fillText(line1, 14, 74, w - 28);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 19px "IBM Plex Mono", monospace';
  ctx.fillText(line2, 14, 112, w - 28);
}

/**
 * Modular heavy AC benches for BEEE-05 (Series RLC Resonance Decade Rack)
 * and BEEE-06 (415V 3-Phase Star/Delta Variac & Lamp-Inductor Load Bench).
 */
export class ACPowerBench3D {
  readonly group = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];

  private readonly rlcGroup = new THREE.Group();
  private readonly threePhaseGroup = new THREE.Group();

  private readonly rlcObstacles: ChassisObstacle[] = [];
  private readonly threePhaseObstacles: ChassisObstacle[] = [];

  private readonly rlcTerminals = new Map<TerminalRef, { anchor: THREE.Object3D; normal: THREE.Vector3 }>();
  private readonly threePhaseTerminals = new Map<
    TerminalRef,
    { anchor: THREE.Object3D; normal: THREE.Vector3 }
  >();

  // BEEE-05 Series RLC dynamic parts
  private readonly acFreqKnob: THREE.Object3D;
  private readonly decadeKnobs: Record<'R' | 'L' | 'C', THREE.Object3D>;
  private readonly srcCanvas: HTMLCanvasElement;
  private readonly srcTex: THREE.CanvasTexture;
  private readonly rCanvas: HTMLCanvasElement;
  private readonly rTex: THREE.CanvasTexture;
  private readonly lCanvas: HTMLCanvasElement;
  private readonly lTex: THREE.CanvasTexture;
  private readonly cCanvas: HTMLCanvasElement;
  private readonly cTex: THREE.CanvasTexture;
  private readonly ammCanvas: HTMLCanvasElement;
  private readonly ammTex: THREE.CanvasTexture;
  private readonly resLedMat: THREE.MeshStandardMaterial;

  // BEEE-06 3-Phase dynamic parts
  private readonly variacKnob: THREE.Object3D;
  private readonly breakers: Record<'R' | 'Y' | 'B' | 'N', THREE.Object3D>;
  private readonly bulbMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  private readonly sup3pCanvas: HTMLCanvasElement;
  private readonly sup3pTex: THREE.CanvasTexture;
  private readonly bank3pCanvas: HTMLCanvasElement;
  private readonly bank3pTex: THREE.CanvasTexture;

  private lastKey = '';

  constructor() {
    this.group.name = 'ACPowerBench3D';
    this.rlcGroup.visible = false;
    this.threePhaseGroup.visible = false;
    this.group.add(this.rlcGroup);
    this.group.add(this.threePhaseGroup);

    // ═══════════════════════════════════════════════════════════════════════
    // 1. BEEE-05 SERIES RLC RESONANCE BENCH
    // ═══════════════════════════════════════════════════════════════════════
    const addRlcPost = (
      parent: THREE.Object3D,
      pos: THREE.Vector3,
      rotX: number,
      normal: THREE.Vector3,
      color: number,
      term: TerminalRef,
      label: string,
    ) => {
      const post = makeBindingPost(color);
      post.position.copy(pos);
      post.rotation.x = rotX;
      tagPick(post, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(post);
      parent.add(post);
      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0, 0.17);
      post.add(anchor);
      this.rlcTerminals.set(term, { anchor, normal: normal.clone().normalize() });
    };

    // 1a. Variable AC Signal Source (Left)
    const srcCenter = new THREE.Vector3(-3.8, 0, -0.35);
    const srcBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.55, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.45, metalness: 0.25 }),
    );
    srcBody.position.set(srcCenter.x, 0.82, srcCenter.z);
    srcBody.castShadow = true;
    srcBody.receiveShadow = true;
    this.rlcGroup.add(srcBody);
    this.rlcObstacles.push({
      id: 'AC_SIGNAL_SOURCE',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(srcCenter.x, 0.82, srcCenter.z),
        new THREE.Vector3(2.64, 1.6, 1.84),
      ),
      allowTopPass: false,
    });

    this.srcCanvas = document.createElement('canvas');
    this.srcCanvas.width = 320;
    this.srcCanvas.height = 136;
    this.srcTex = new THREE.CanvasTexture(this.srcCanvas);
    this.srcTex.colorSpace = THREE.SRGBColorSpace;
    const srcScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.72),
      new THREE.MeshBasicMaterial({ map: this.srcTex }),
    );
    srcScreen.position.set(srcCenter.x - 0.18, 1.08, srcCenter.z + 0.91);
    this.rlcGroup.add(srcScreen);

    this.acFreqKnob = makeFlutedKnob(0x64748b, 0.17, 0.14);
    this.acFreqKnob.position.set(srcCenter.x + 0.92, 0.95, srcCenter.z + 0.91);
    this.rlcGroup.add(this.acFreqKnob);

    addRlcPost(
      this.rlcGroup,
      new THREE.Vector3(srcCenter.x - 0.45, 0.34, srcCenter.z + 0.91),
      0,
      new THREE.Vector3(0, 0.2, 1),
      0xdc2626,
      'AC:SRC+',
      'AC Function Gen Output (+)',
    );
    addRlcPost(
      this.rlcGroup,
      new THREE.Vector3(srcCenter.x + 0.45, 0.34, srcCenter.z + 0.91),
      0,
      new THREE.Vector3(0, 0.2, 1),
      0x111827,
      'AC:SRC-',
      'AC Function Gen Return (-)',
    );

    // 1b. Physical R, L, C Decade Substitution Boxes (Center)
    const makeDecadeBox = (
      x: number,
      element: 'R' | 'L' | 'C',
      accentColor: number,
      inTerm: TerminalRef,
      outTerm: TerminalRef,
    ) => {
      const w = 1.28;
      const h = 0.88;
      const d = 1.35;
      const z = 0.35;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: 0x262f3d, roughness: 0.48, metalness: 0.18 }),
      );
      box.position.set(x, h * 0.5 + 0.04, z);
      box.castShadow = true;
      box.receiveShadow = true;
      this.rlcGroup.add(box);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.02, 0.08, d + 0.02),
        new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4 }),
      );
      cap.position.set(x, h + 0.06, z);
      this.rlcGroup.add(cap);

      this.rlcObstacles.push({
        id: `DECADE_${element}`,
        box: new THREE.Box3().setFromCenterAndSize(
          new THREE.Vector3(x, h * 0.5 + 0.04, z),
          new THREE.Vector3(w + 0.04, h + 0.08, d + 0.04),
        ),
        allowTopPass: true,
      });

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(1.06, 0.52),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      face.position.set(x, 0.52, z + d * 0.5 + 0.01);
      this.rlcGroup.add(face);

      const dial = makeFlutedKnob(accentColor, 0.16, 0.12);
      dial.rotation.x = -Math.PI / 2;
      dial.position.set(x, h + 0.1, z - 0.18);
      tagPick(dial, { kind: 'rlc-dial', element }, `${element} Decade Selector (Click to step)`);
      this.interactiveObjects.push(dial);
      this.rlcGroup.add(dial);

      addRlcPost(
        this.rlcGroup,
        new THREE.Vector3(x - 0.34, h + 0.1, z + 0.36),
        -Math.PI / 2,
        new THREE.Vector3(0, 1, 0.25),
        0xf59e0b,
        inTerm,
        `${element} Decade IN`,
      );
      addRlcPost(
        this.rlcGroup,
        new THREE.Vector3(x + 0.34, h + 0.1, z + 0.36),
        -Math.PI / 2,
        new THREE.Vector3(0, 1, 0.25),
        0x38bdf8,
        outTerm,
        `${element} Decade OUT`,
      );

      return { canvas, tex, dial };
    };

    const rBox = makeDecadeBox(-0.7, 'R', 0x78350f, 'AC:R_IN', 'AC:R_OUT');
    const lBox = makeDecadeBox(0.9, 'L', 0x0e7490, 'AC:L_IN', 'AC:L_OUT');
    const cBox = makeDecadeBox(2.5, 'C', 0x047857, 'AC:C_IN', 'AC:C_OUT');
    this.decadeKnobs = { R: rBox.dial, L: lBox.dial, C: cBox.dial };
    this.rCanvas = rBox.canvas;
    this.rTex = rBox.tex;
    this.lCanvas = lBox.canvas;
    this.lTex = lBox.tex;
    this.cCanvas = cBox.canvas;
    this.cTex = cBox.tex;

    // 1c. Digital True-RMS AC Ammeter & Phase Meter (Right)
    const ammCenter = new THREE.Vector3(4.65, 0, -0.15);
    const ammBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.25, 1.45, 1.55),
      new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.42, metalness: 0.25 }),
    );
    ammBody.position.set(ammCenter.x, 0.77, ammCenter.z);
    ammBody.castShadow = true;
    ammBody.receiveShadow = true;
    this.rlcGroup.add(ammBody);
    this.rlcObstacles.push({
      id: 'AC_AMMETER_PHASE',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(ammCenter.x, 0.77, ammCenter.z),
        new THREE.Vector3(2.29, 1.5, 1.6),
      ),
      allowTopPass: false,
    });

    this.ammCanvas = document.createElement('canvas');
    this.ammCanvas.width = 320;
    this.ammCanvas.height = 144;
    this.ammTex = new THREE.CanvasTexture(this.ammCanvas);
    this.ammTex.colorSpace = THREE.SRGBColorSpace;
    const ammScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.85, 0.78),
      new THREE.MeshBasicMaterial({ map: this.ammTex }),
    );
    ammScreen.position.set(ammCenter.x, 1.0, ammCenter.z + 0.785);
    this.rlcGroup.add(ammScreen);

    this.resLedMat = new THREE.MeshStandardMaterial({
      color: 0x22e56b,
      emissive: 0x22e56b,
      emissiveIntensity: 0.08,
    });
    const resLed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), this.resLedMat);
    resLed.position.set(ammCenter.x + 0.85, 1.36, ammCenter.z + 0.79);
    this.rlcGroup.add(resLed);

    addRlcPost(
      this.rlcGroup,
      new THREE.Vector3(ammCenter.x - 0.45, 0.34, ammCenter.z + 0.785),
      0,
      new THREE.Vector3(0, 0.2, 1),
      0xdc2626,
      'AC:AMM_IN',
      'AC Ammeter IN Socket',
    );
    addRlcPost(
      this.rlcGroup,
      new THREE.Vector3(ammCenter.x + 0.45, 0.34, ammCenter.z + 0.785),
      0,
      new THREE.Vector3(0, 0.2, 1),
      0x111827,
      'AC:AMM_OUT',
      'AC Ammeter OUT Socket',
    );

    // ═══════════════════════════════════════════════════════════════════════
    // 2. BEEE-06 3-PHASE STAR & DELTA VARIAC / LOAD RACK
    // ═══════════════════════════════════════════════════════════════════════
    const add3pPost = (
      pos: THREE.Vector3,
      color: number,
      term: TerminalRef,
      label: string,
    ) => {
      const post = makeBindingPost(color);
      post.position.copy(pos);
      tagPick(post, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(post);
      this.threePhaseGroup.add(post);
      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0, 0.17);
      post.add(anchor);
      this.threePhaseTerminals.set(term, { anchor, normal: new THREE.Vector3(0, 0.25, 1).normalize() });
    };

    // 2a. Left: 415V 3-Phase Variac & RYBN Breaker Console
    const supCenter = new THREE.Vector3(-3.4, 0, -0.35);
    const supBody = new THREE.Mesh(
      new THREE.BoxGeometry(3.15, 1.95, 1.85),
      new THREE.MeshStandardMaterial({ color: 0x202733, roughness: 0.45, metalness: 0.28 }),
    );
    supBody.position.set(supCenter.x, 1.02, supCenter.z);
    supBody.castShadow = true;
    supBody.receiveShadow = true;
    this.threePhaseGroup.add(supBody);
    this.threePhaseObstacles.push({
      id: 'THREE_PHASE_VARIAC',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(supCenter.x, 1.02, supCenter.z),
        new THREE.Vector3(3.2, 2.0, 1.9),
      ),
      allowTopPass: false,
    });

    this.sup3pCanvas = document.createElement('canvas');
    this.sup3pCanvas.width = 360;
    this.sup3pCanvas.height = 140;
    this.sup3pTex = new THREE.CanvasTexture(this.sup3pCanvas);
    this.sup3pTex.colorSpace = THREE.SRGBColorSpace;
    const supScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.72),
      new THREE.MeshBasicMaterial({ map: this.sup3pTex }),
    );
    supScreen.position.set(supCenter.x - 0.35, 1.48, supCenter.z + 0.935);
    this.threePhaseGroup.add(supScreen);

    this.variacKnob = makeFlutedKnob(0x334155, 0.24, 0.16);
    this.variacKnob.position.set(supCenter.x + 0.98, 1.44, supCenter.z + 0.935);
    this.threePhaseGroup.add(this.variacKnob);

    const makeMcb = (xOff: number, line: 'R' | 'Y' | 'B' | 'N', color: number, term: TerminalRef) => {
      const mcb = new THREE.Group();
      mcb.position.set(supCenter.x + xOff, 0.86, supCenter.z + 0.935);
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.32, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
      );
      mcb.add(base);

      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.07, 0.18),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 }),
      );
      handle.position.z = 0.09;
      mcb.add(handle);
      tagPick(mcb, { kind: '3p-breaker', line }, `Toggle Line ${line} Breaker (Click)`);
      this.interactiveObjects.push(mcb);
      this.threePhaseGroup.add(mcb);

      add3pPost(
        new THREE.Vector3(supCenter.x + xOff, 0.36, supCenter.z + 0.935),
        color,
        term,
        `3-Phase ${line} Supply Terminal`,
      );
      return mcb;
    };

    this.breakers = {
      R: makeMcb(-1.05, 'R', 0xef4444, '3P:R_SUP'),
      Y: makeMcb(-0.35, 'Y', 0xeab308, '3P:Y_SUP'),
      B: makeMcb(0.35, 'B', 0x3b82f6, '3P:B_SUP'),
      N: makeMcb(1.05, 'N', 0x64748b, '3P:N_SUP'),
    };

    // 2b. Right: Star / Delta Load Bank + Live Meter Console
    const bankCenter = new THREE.Vector3(1.85, 0, 0.0);
    const bankLower = new THREE.Mesh(
      new THREE.BoxGeometry(5.3, 0.82, 1.85),
      new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.45, metalness: 0.25 }),
    );
    bankLower.position.set(bankCenter.x, 0.45, bankCenter.z);
    bankLower.castShadow = true;
    bankLower.receiveShadow = true;
    this.threePhaseGroup.add(bankLower);

    const bankUpper = new THREE.Mesh(
      new THREE.BoxGeometry(5.3, 0.98, 1.05),
      new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.42, metalness: 0.28 }),
    );
    bankUpper.position.set(bankCenter.x, 1.32, -0.35);
    bankUpper.castShadow = true;
    this.threePhaseGroup.add(bankUpper);

    this.threePhaseObstacles.push({
      id: 'THREE_PHASE_LOAD_BANK',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(bankCenter.x, 0.45, bankCenter.z),
        new THREE.Vector3(5.34, 0.86, 1.9),
      ),
      allowTopPass: true,
    });

    this.bank3pCanvas = document.createElement('canvas');
    this.bank3pCanvas.width = 480;
    this.bank3pCanvas.height = 176;
    this.bank3pTex = new THREE.CanvasTexture(this.bank3pCanvas);
    this.bank3pTex.colorSpace = THREE.SRGBColorSpace;
    const bankScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.82),
      new THREE.MeshBasicMaterial({ map: this.bank3pTex }),
    );
    bankScreen.position.set(bankCenter.x + 1.35, 1.32, 0.19);
    this.threePhaseGroup.add(bankScreen);

    const makeLampColumn = (xOff: number) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.15,
        roughness: 0.25,
      });
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 18), mat);
      globe.position.set(bankCenter.x + xOff, 1.48, 0.35);
      this.threePhaseGroup.add(globe);
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.14, 0.46, 16),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.35 }),
      );
      neck.position.set(bankCenter.x + xOff, 1.12, 0.35);
      this.threePhaseGroup.add(neck);
      return mat;
    };

    this.bulbMats = [makeLampColumn(-2.05), makeLampColumn(-1.15), makeLampColumn(-0.25)];

    const zTerms: Array<[number, number, TerminalRef, string]> = [
      [-2.15, 0xef4444, '3P:Z1_A', 'Load Z1 Input A (Red Phase)'],
      [-1.5, 0x64748b, '3P:Z1_B', 'Load Z1 Output B'],
      [-0.6, 0xeab308, '3P:Z2_A', 'Load Z2 Input A (Yellow Phase)'],
      [0.05, 0x64748b, '3P:Z2_B', 'Load Z2 Output B'],
      [0.95, 0x3b82f6, '3P:Z3_A', 'Load Z3 Input A (Blue Phase)'],
      [1.6, 0x64748b, '3P:Z3_B', 'Load Z3 Output B'],
    ];
    for (const [xOff, col, term, label] of zTerms) {
      add3pPost(new THREE.Vector3(bankCenter.x + xOff, 0.38, 0.94), col, term, label);
    }
  }

  setBenchMode(benchType: string) {
    this.rlcGroup.visible = benchType === 'ac_rlc';
    this.threePhaseGroup.visible = benchType === 'three_phase';
    this.group.visible = this.rlcGroup.visible || this.threePhaseGroup.visible;
  }

  syncRlc(acRlc: AcRlcConfig, acSol: ACPhasorSolution | null) {
    if (!this.rlcGroup.visible) return;
    const fNorm = Math.log10(Math.max(100, acRlc.frequencyHz) / 100) / Math.log10(60);
    this.acFreqKnob.rotation.z = -((-135 + fNorm * 270) * Math.PI) / 180;
    this.decadeKnobs.R.rotation.y = -(acRlc.rOhms * 0.04) % (Math.PI * 2);
    this.decadeKnobs.L.rotation.y = -(acRlc.lHenries * 120) % (Math.PI * 2);
    this.decadeKnobs.C.rotation.y = -(acRlc.cFarads * 1e6 * 1.1) % (Math.PI * 2);

    const iPh = acSol?.branchCurrents.AMM;
    const iMa = (iPh?.mag ?? 0) * 1000;
    const phaseDeg = iPh?.phaseDeg ?? 0;
    const locked = iMa > 1 && Math.abs(phaseDeg) < 2.0;
    this.resLedMat.emissiveIntensity = locked ? 2.0 : 0.08;

    const key = `rlc|${acRlc.frequencyHz}|${acRlc.rmsV}|${acRlc.rOhms}|${acRlc.lHenries}|${acRlc.cFarads}|${iMa.toFixed(1)}|${phaseDeg.toFixed(1)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    drawScreen(
      this.srcCanvas,
      'AC VARIABLE SOURCE',
      `${acRlc.frequencyHz} Hz`,
      `V_RMS = ${acRlc.rmsV.toFixed(1)} V SINE`,
      '#38bdf8',
    );
    drawScreen(this.rCanvas, 'RESISTANCE DECADE', `${acRlc.rOhms} Ohm`, 'SERIES R', '#fbbf24');
    drawScreen(
      this.lCanvas,
      'INDUCTANCE DECADE',
      `${(acRlc.lHenries * 1000).toFixed(0)} mH`,
      'SERIES L',
      '#22d3ee',
    );
    drawScreen(
      this.cCanvas,
      'CAPACITANCE DECADE',
      `${(acRlc.cFarads * 1e6).toFixed(2)} uF`,
      'SERIES C',
      '#34d399',
    );
    drawScreen(
      this.ammCanvas,
      locked ? 'AMMETER · RESONANT!' : 'AC TRUE-RMS METER',
      `${iMa.toFixed(1)} mA`,
      `Phase: ${phaseDeg >= 0 ? '+' : ''}${phaseDeg.toFixed(1)} deg`,
      locked ? '#22e56b' : '#3fe4ff',
    );
    this.srcTex.needsUpdate = true;
    this.rTex.needsUpdate = true;
    this.lTex.needsUpdate = true;
    this.cTex.needsUpdate = true;
    this.ammTex.needsUpdate = true;
  }

  syncThreePhase(cfg: ThreePhaseConfig, res: ThreePhaseResult | null) {
    if (!this.threePhaseGroup.visible) return;
    const vNorm = Math.max(0, Math.min(1, (cfg.lineVoltageRmsV - 100) / 340));
    this.variacKnob.rotation.z = -((-135 + vNorm * 270) * Math.PI) / 180;

    this.breakers.R.rotation.x = cfg.openLines.R ? 0.55 : -0.35;
    this.breakers.Y.rotation.x = cfg.openLines.Y ? 0.55 : -0.35;
    this.breakers.B.rotation.x = cfg.openLines.B ? 0.55 : -0.35;
    this.breakers.N.rotation.x = !cfg.neutralConnected || cfg.openLines.N ? 0.55 : -0.35;

    const iph = [res?.iPhase1A.mag ?? 0, res?.iPhase2A.mag ?? 0, res?.iPhase3A.mag ?? 0];
    this.bulbMats.forEach((mat, idx) => {
      const branchR = idx === 0 ? cfg.rOhms * cfg.unbalanceFactorR : cfg.rOhms;
      const powerW = iph[idx] * iph[idx] * branchR;
      mat.emissiveIntensity = Math.min(2.2, 0.05 + powerW / 700);
    });

    const key = [
      '3p',
      cfg.connection,
      cfg.lineVoltageRmsV,
      cfg.neutralConnected,
      cfg.unbalanceFactorR,
      cfg.openLines.R,
      cfg.openLines.Y,
      cfg.openLines.B,
      cfg.openLines.N,
      res?.vPhaseRnV.toFixed(1),
      res?.iLineRA.mag.toFixed(2),
      res?.iNeutralA.mag.toFixed(2),
      res?.lineToPhaseVoltageRatio.toFixed(3),
      res?.lineToPhaseCurrentRatio.toFixed(3),
      res?.wattmeter1W.toFixed(0),
      res?.wattmeter2W.toFixed(0),
      res?.totalActivePowerW.toFixed(0),
    ].join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;

    const wSum = (res?.wattmeter1W ?? 0) + (res?.wattmeter2W ?? 0);
    drawScreen(
      this.sup3pCanvas,
      `415V 3-PH VARIAC (${cfg.connection})`,
      `V_L = ${cfg.lineVoltageRmsV.toFixed(0)} V`,
      `R:${cfg.openLines.R ? 'OFF' : 'ON'} Y:${cfg.openLines.Y ? 'OFF' : 'ON'} B:${cfg.openLines.B ? 'OFF' : 'ON'} N:${cfg.neutralConnected && !cfg.openLines.N ? 'ON' : 'OFF'}`,
      '#f59e0b',
    );
    drawScreen(
      this.bank3pCanvas,
      `${cfg.connection} · P=${(res?.totalActivePowerW ?? 0).toFixed(0)}W · W1+W2=${wSum.toFixed(0)}W`,
      `I_R:${(res?.iLineRA.mag ?? 0).toFixed(2)}A I_N:${(res?.iNeutralA.mag ?? 0).toFixed(2)}A`,
      `VL/Vph=${(res?.lineToPhaseVoltageRatio ?? 0).toFixed(3)} IL/Iph=${(res?.lineToPhaseCurrentRatio ?? 0).toFixed(3)}`,
      '#22e56b',
    );
    this.sup3pTex.needsUpdate = true;
    this.bank3pTex.needsUpdate = true;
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
    const map = this.rlcGroup.visible
      ? this.rlcTerminals
      : this.threePhaseGroup.visible
        ? this.threePhaseTerminals
        : null;
    if (!map) return out;
    map.forEach(({ anchor, normal }, term) => {
      out.set(term, {
        position: anchor.getWorldPosition(new THREE.Vector3()),
        normal,
        isBreadboard: false,
      });
    });
    return out;
  }

  getObstacles(): ChassisObstacle[] {
    if (this.rlcGroup.visible) return this.rlcObstacles;
    if (this.threePhaseGroup.visible) return this.threePhaseObstacles;
    return [];
  }

  dispose() {
    this.srcTex.dispose();
    this.rTex.dispose();
    this.lTex.dispose();
    this.cTex.dispose();
    this.ammTex.dispose();
    this.sup3pTex.dispose();
    this.bank3pTex.dispose();
  }
}
