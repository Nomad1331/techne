import * as THREE from 'three';
import type { ThreePhaseResult, ACPhasorSolution, TerminalRef } from '@techne/engine';
import type { AcRlcConfig, ThreePhaseConfig } from '../data/experiments.js';
import type { ChassisObstacle, WireTerminalPose } from '../scene/wireRouter.js';

export type AcBenchPickAction =
  | { kind: 'rlc-dial'; element: 'R' | 'L' | 'C' }
  | { kind: '3p-breaker'; line: 'R' | 'Y' | 'B' | 'N' }
  | { kind: '3p-variac-drag' }
  | { kind: '3p-star-delta' }
  | { kind: '3p-cam-switch'; phaseIdx: 0 | 1 | 2; stepCount: number }
  | { kind: '3p-probe-toggle' }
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
  ctx.fillText(title, 14, 30, w - 28);

  ctx.fillStyle = accent;
  ctx.font = '700 30px "IBM Plex Mono", monospace';
  ctx.fillText(line1, 14, 74, w - 28);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 19px "IBM Plex Mono", monospace';
  ctx.fillText(line2, 14, 112, w - 28);
}

/** Creates the perforated dual steel door texture matching ME Load Bank cabinet photo. */
function makePerforatedCabinetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#b9b5ab';
  ctx.fillRect(0, 0, 512, 384);

  // Two recessed perforated grille bays
  const drawGrillBay = (bx: number, bw: number) => {
    ctx.fillStyle = '#33363b';
    ctx.fillRect(bx, 28, bw, 326);
    ctx.strokeStyle = '#7b7870';
    ctx.lineWidth = 4;
    ctx.strokeRect(bx, 28, bw, 326);
    ctx.fillStyle = '#181a1d';
    for (let y = 38; y < 344; y += 10) {
      for (let x = bx + 8; x < bx + bw - 8; x += 10) {
        ctx.fillRect(x, y, 5, 5);
      }
    }
  };
  drawGrillBay(22, 224);
  drawGrillBay(266, 224);

  // ME LOAD BANK metallic badge top-left of right bay
  ctx.fillStyle = '#111827';
  ctx.fillRect(284, 54, 128, 70);
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 2;
  ctx.strokeRect(288, 58, 120, 62);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 16px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ME', 348, 80);
  ctx.font = 'bold 13px "IBM Plex Sans", sans-serif';
  ctx.fillText('LOAD BANK', 348, 102);

  // Brass door latch key on right bay
  ctx.fillStyle = '#a16207';
  ctx.beginPath();
  ctx.arc(338, 198, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(334, 206, 12, 34);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Creates Cresta 3-Phase Auto-Transformer rating plate texture. */
function makeVariacFrontTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 480;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#d6d0c0';
  ctx.fillRect(0, 0, 320, 480);

  ctx.fillStyle = '#181a1d';
  ctx.fillRect(46, 142, 228, 196);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(52, 148, 216, 184);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 17px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('3-PHASE AUTO TRANSFORMER', 160, 178, 200);
  ctx.font = '600 14px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('IN: 415V  3-PH  50Hz', 160, 214);
  ctx.fillText('OUT: 0 - 470V  15A', 160, 240);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 13px "IBM Plex Sans", sans-serif';
  ctx.fillText('CRESTA INSTRUMENTS', 160, 312);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeVariacTopDialTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dedad0';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(128, 128, 92, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    ctx.fillText(`${i * 60}`, 128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Draws an analog moving-iron meter scale & sweeping red needle onto a 160x136 canvas. */
function drawAnalogMeter(
  canvas: HTMLCanvasElement,
  title: string,
  valueText: string,
  fraction: number,
  accent: string,
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  const cx = w * 0.5;
  const cy = h * 0.86;
  const r = h * 0.62;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();

  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * 1.18 + (i / 6) * Math.PI * 0.64;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }

  const clamped = Math.max(0, Math.min(1, fraction));
  const needleAng = Math.PI * 1.18 + clamped * Math.PI * 0.64;
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleAng) * (r - 6), cy + Math.sin(needleAng) * (r - 6));
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = 'bold 16px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.fillText(title, 10, 22);

  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.fillText(valueText, w - 10, 22);
}

/**
 * Modular heavy AC benches for BEEE-05 (Series RLC Resonance Decade Rack)
 * and BEEE-06 (Cresta 3-Phase Variac + ME 3-Phase Load Bank + Benchtop Portable Meters).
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

  // BEEE-06 3-Phase Cresta Variac + ME Load Bank dynamic parts
  private readonly variacKnob: THREE.Object3D;
  private readonly starDeltaLever: THREE.Object3D;
  private readonly breakers: Record<'R' | 'Y' | 'B' | 'N', THREE.Object3D>;
  private readonly camSwitchHandles: Array<[THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D]> = [];
  private readonly bulbCageMats: Array<THREE.MeshStandardMaterial[]> = [[], [], []];
  private readonly panelMeterCanvases: HTMLCanvasElement[] = [];
  private readonly panelMeterTexs: THREE.CanvasTexture[] = [];
  private readonly portableVoltCanvas: HTMLCanvasElement;
  private readonly portableVoltTex: THREE.CanvasTexture;
  private readonly portableAmpCanvas: HTMLCanvasElement;
  private readonly portableAmpTex: THREE.CanvasTexture;
  private readonly benchSummaryCanvas: HTMLCanvasElement;
  private readonly benchSummaryTex: THREE.CanvasTexture;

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

      const dialHolder = new THREE.Group();
      dialHolder.position.set(x, h + 0.1, z - 0.18);
      const collarRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.25, 0.018, 24),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }),
      );
      collarRing.position.y = 0.009;
      dialHolder.add(collarRing);

      const dial = new THREE.Group();
      dial.position.y = 0.018;
      const knobCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.17, 0.13, 18),
        new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4, metalness: 0.16 }),
      );
      knobCyl.position.y = 0.065;
      knobCyl.castShadow = true;
      dial.add(knobCyl);
      const knobPtr = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, 0.025, 0.15),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }),
      );
      knobPtr.position.set(0, 0.135, -0.065);
      dial.add(knobPtr);
      dialHolder.add(dial);
      tagPick(dialHolder, { kind: 'rlc-dial', element }, `${element} Decade Selector (Click to step)`);
      this.interactiveObjects.push(dialHolder);
      this.rlcGroup.add(dialHolder);

      addRlcPost(
        this.rlcGroup,
        new THREE.Vector3(x - 0.34, h + 0.1, z + 0.26),
        -Math.PI / 2,
        new THREE.Vector3(0, 1, 0.05),
        0xf59e0b,
        inTerm,
        `${element} Decade IN`,
      );
      addRlcPost(
        this.rlcGroup,
        new THREE.Vector3(x + 0.34, h + 0.1, z + 0.26),
        -Math.PI / 2,
        new THREE.Vector3(0, 1, 0.05),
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
    // 2. BEEE-06 CRESTA 3-PHASE VARIAC + ME LOAD BANK + PORTABLE METERS
    // ═══════════════════════════════════════════════════════════════════════
    const add3pPost = (
      pos: THREE.Vector3,
      color: number,
      term: TerminalRef,
      label: string,
      normal = new THREE.Vector3(0, 0.28, 1),
    ) => {
      const post = makeBindingPost(color);
      post.position.copy(pos);
      tagPick(post, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(post);
      this.threePhaseGroup.add(post);
      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0, 0.17);
      post.add(anchor);
      this.threePhaseTerminals.set(term, { anchor, normal: normal.clone().normalize() });
    };

    // 2a. Left: Tall Beige 3-Phase Auto-Transformer (Variac) with top star-grip handwheel
    const varCenter = new THREE.Vector3(-3.85, 0, 0.05);
    const beigeMat = new THREE.MeshStandardMaterial({ color: 0xd5cfbe, roughness: 0.52, metalness: 0.14 });
    const varBody = new THREE.Mesh(new THREE.BoxGeometry(1.68, 2.38, 1.54), beigeMat);
    varBody.position.set(varCenter.x, 1.25, varCenter.z);
    varBody.castShadow = true;
    varBody.receiveShadow = true;
    this.threePhaseGroup.add(varBody);

    const varFootMat = new THREE.MeshStandardMaterial({ color: 0x9c9584, roughness: 0.65 });
    for (const fx of [-0.66, 0.66]) {
      for (const fz of [-0.58, 0.58]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.18), varFootMat);
        leg.position.set(varCenter.x + fx, 0.06, varCenter.z + fz);
        this.threePhaseGroup.add(leg);
      }
    }

    const varFrontPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.56, 2.24),
      new THREE.MeshStandardMaterial({ map: makeVariacFrontTexture(), roughness: 0.48 }),
    );
    varFrontPlate.position.set(varCenter.x, 1.25, varCenter.z + 0.775);
    this.threePhaseGroup.add(varFrontPlate);

    const varDialPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.24, 1.24),
      new THREE.MeshBasicMaterial({ map: makeVariacTopDialTexture() }),
    );
    varDialPlate.rotation.x = -Math.PI / 2;
    varDialPlate.position.set(varCenter.x, 2.445, varCenter.z - 0.06);
    this.threePhaseGroup.add(varDialPlate);

    // Interactive Top Star Handwheel Variac Knob
    const variacWheel = new THREE.Group();
    const wheelCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.32, 0.18, 18),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 }),
    );
    wheelCore.position.y = 0.09;
    variacWheel.add(wheelCore);
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.14, 0.36),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 }),
      );
      spoke.position.set(Math.sin(ang) * 0.2, 0.1, Math.cos(ang) * 0.2);
      spoke.rotation.y = ang;
      variacWheel.add(spoke);
    }
    const varPtr = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.04, 0.44),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }),
    );
    varPtr.position.set(0, 0.19, -0.14);
    variacWheel.add(varPtr);
    variacWheel.position.set(varCenter.x, 2.45, varCenter.z - 0.06);
    tagPick(variacWheel, { kind: '3p-variac-drag' }, '3-Phase Variac Handwheel (Drag Up/Down for V_L)');
    this.interactiveObjects.push(variacWheel);
    this.variacKnob = variacWheel;
    this.threePhaseGroup.add(variacWheel);

    this.threePhaseObstacles.push({
      id: 'THREE_PHASE_VARIAC',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(varCenter.x, 1.25, varCenter.z),
        new THREE.Vector3(1.74, 2.52, 1.58),
      ),
      allowTopPass: false,
    });

    const makeMcb = (xOff: number, line: 'R' | 'Y' | 'B' | 'N', color: number, term: TerminalRef) => {
      const mcb = new THREE.Group();
      mcb.position.set(varCenter.x + xOff, 2.28, varCenter.z + 0.785);
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.22, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
      );
      mcb.add(base);
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.05, 0.12),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 }),
      );
      handle.position.z = 0.06;
      mcb.add(handle);
      tagPick(mcb, { kind: '3p-breaker', line }, `Line ${line} MCB Breaker (Click to open/close)`);
      this.interactiveObjects.push(mcb);
      this.threePhaseGroup.add(mcb);

      add3pPost(
        new THREE.Vector3(varCenter.x + xOff, 2.02, varCenter.z + 0.79),
        color,
        term,
        `3-Phase Variac ${line} Output Terminal`,
      );
      return mcb;
    };

    this.breakers = {
      R: makeMcb(-0.56, 'R', 0xef4444, '3P:R_SUP'),
      Y: makeMcb(-0.19, 'Y', 0xeab308, '3P:Y_SUP'),
      B: makeMcb(0.19, 'B', 0x3b82f6, '3P:B_SUP'),
      N: makeMcb(0.56, 'N', 0x64748b, '3P:N_SUP'),
    };

    // 2b. Center: ME LOAD BANK Cabinet (Perforated cabinet + brown cam switchboard + 6-meter upper hood)
    const bankCenter = new THREE.Vector3(0.45, 0, 0.1);
    const bankBody = new THREE.Mesh(
      new THREE.BoxGeometry(3.85, 1.56, 1.8),
      new THREE.MeshStandardMaterial({ color: 0xc2beb4, roughness: 0.52, metalness: 0.18 }),
    );
    bankBody.position.set(bankCenter.x, 0.82, bankCenter.z);
    bankBody.castShadow = true;
    bankBody.receiveShadow = true;
    this.threePhaseGroup.add(bankBody);

    const doorFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.68, 1.44),
      new THREE.MeshStandardMaterial({ map: makePerforatedCabinetTexture(), roughness: 0.5 }),
    );
    doorFace.position.set(bankCenter.x, 0.82, bankCenter.z + 0.905);
    this.threePhaseGroup.add(doorFace);

    // Slanted dark brown phenolic switchboard deck atop cabinet
    const phenolicDeck = new THREE.Group();
    phenolicDeck.position.set(bankCenter.x, 1.66, bankCenter.z + 0.15);
    phenolicDeck.rotation.x = 0.14;
    this.threePhaseGroup.add(phenolicDeck);

    const phenolicTop = new THREE.Mesh(
      new THREE.BoxGeometry(3.88, 0.1, 1.56),
      new THREE.MeshStandardMaterial({ color: 0x4b2b18, roughness: 0.45 }),
    );
    phenolicDeck.add(phenolicTop);

    // Interactive Star / Delta link toggle switch on front-left of phenolic deck
    const starDeltaSwitch = new THREE.Group();
    starDeltaSwitch.position.set(-1.58, 0.08, 0.25);
    const sdPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.04, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }),
    );
    starDeltaSwitch.add(sdPlate);
    this.starDeltaLever = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.14, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }),
    );
    this.starDeltaLever.position.y = 0.07;
    starDeltaSwitch.add(this.starDeltaLever);
    tagPick(starDeltaSwitch, { kind: '3p-star-delta' }, 'Switch Star (Y) / Delta (Δ) Patch Links');
    this.interactiveObjects.push(starDeltaSwitch);
    phenolicDeck.add(starDeltaSwitch);

    // 3 Rows (R, Y, B) x 6 Columns of iconic Yellow-Plate / Red-Cam Load Switches on right 75% of phenolic deck!
    const camYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38 });
    const camRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32 });
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const zLocal = -0.34 + rIdx * 0.35;
      const rowHandles: THREE.Object3D[] = [];
      for (let col = 0; col < 6; col++) {
        const step = col + 1;
        const xLocal = -0.78 + col * 0.48;
        const swGroup = new THREE.Group();
        swGroup.position.set(xLocal, 0.07, zLocal);

        const baseSq = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.28), camYellowMat);
        swGroup.add(baseSq);

        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.22), camRedMat);
        handle.position.y = 0.055;
        swGroup.add(handle);

        const pLetter = rIdx === 0 ? 'R' : rIdx === 1 ? 'Y' : 'B';
        tagPick(
          swGroup,
          { kind: '3p-cam-switch', phaseIdx: rIdx as 0 | 1 | 2, stepCount: step },
          `Load Bank ${pLetter} Step ${step} Switch (Click to toggle)`,
        );
        this.interactiveObjects.push(swGroup);
        phenolicDeck.add(swGroup);
        rowHandles.push(handle);
      }
      this.camSwitchHandles.push(
        rowHandles as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D],
      );
    }

    // 6 Star/Delta binding terminals mounted along front apron rail below phenolic deck
    const zTerms: Array<[number, number, TerminalRef, string]> = [
      [-1.56, 0xef4444, '3P:Z1_A', 'Phase R Load In (Z1_A)'],
      [-1.08, 0x64748b, '3P:Z1_B', 'Phase R Load Out (Z1_B)'],
      [-0.6, 0xeab308, '3P:Z2_A', 'Phase Y Load In (Z2_A)'],
      [-0.12, 0x64748b, '3P:Z2_B', 'Phase Y Load Out (Z2_B)'],
      [0.36, 0x3b82f6, '3P:Z3_A', 'Phase B Load In (Z3_A)'],
      [0.84, 0x64748b, '3P:Z3_B', 'Phase B Load Out (Z3_B)'],
    ];
    for (const [xOff, col, term, label] of zTerms) {
      add3pPost(new THREE.Vector3(bankCenter.x + xOff, 1.55, bankCenter.z + 0.94), col, term, label);
    }

    // Recessed Angled Upper Hood holding 6 Analog Moving-Iron Panel Meters (VR, AR, VY, AY, VB, AB)
    const meterHood = new THREE.Mesh(
      new THREE.BoxGeometry(3.86, 0.72, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xc9c5bc, roughness: 0.48 }),
    );
    meterHood.position.set(bankCenter.x, 2.1, bankCenter.z - 0.62);
    meterHood.castShadow = true;
    this.threePhaseGroup.add(meterHood);

    for (let m = 0; m < 6; m++) {
      const cv = document.createElement('canvas');
      cv.width = 160;
      cv.height = 136;
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.panelMeterCanvases.push(cv);
      this.panelMeterTexs.push(tex);

      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(0.54, 0.46),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      scr.position.set(bankCenter.x - 1.52 + m * 0.608, 2.1, bankCenter.z - 0.335);
      this.threePhaseGroup.add(scr);
    }

    this.threePhaseObstacles.push({
      id: 'THREE_PHASE_LOAD_BANK',
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(bankCenter.x, 0.9, bankCenter.z),
        new THREE.Vector3(3.9, 1.72, 1.84),
      ),
      allowTopPass: true,
    });

    // 2c. Right Adjacent Structural Steel Wire Lamp Load Cage (3 phases x 6 lamps on ceramic strips!)
    const cageX = 3.65;
    const cageZ = 0.15;
    const cageW = 1.72;
    const cageH = 2.2;
    const cageD = 1.54;
    const steelBarMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.4 });

    for (const cxOff of [-cageW * 0.5, cageW * 0.5]) {
      for (const czOff of [-cageD * 0.5, cageD * 0.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, cageH, 0.055), steelBarMat);
        post.position.set(cageX + cxOff, cageH * 0.5 + 0.08, cageZ + czOff);
        this.threePhaseGroup.add(post);
      }
    }
    for (const cy of [0.16, 2.28]) {
      for (const czOff of [-cageD * 0.5, cageD * 0.5]) {
        const xBar = new THREE.Mesh(new THREE.BoxGeometry(cageW + 0.05, 0.05, 0.05), steelBarMat);
        xBar.position.set(cageX, cy, cageZ + czOff);
        this.threePhaseGroup.add(xBar);
      }
      for (const cxOff of [-cageW * 0.5, cageW * 0.5]) {
        const zBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, cageD + 0.05), steelBarMat);
        zBar.position.set(cageX + cxOff, cy, cageZ);
        this.threePhaseGroup.add(zBar);
      }
    }
    const cageBase = new THREE.Mesh(
      new THREE.BoxGeometry(cageW + 0.06, 0.16, cageD + 0.06),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 }),
    );
    cageBase.position.set(cageX, 0.08, cageZ);
    this.threePhaseGroup.add(cageBase);

    const railWoodMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.5 });
    const socketMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 });
    for (let row = 0; row < 3; row++) {
      const rowY = 0.58 + (2 - row) * 0.62;
      const rowZ = cageZ + (row % 2 === 0 ? 0.16 : -0.16);
      const busStrip = new THREE.Mesh(new THREE.BoxGeometry(cageW - 0.12, 0.055, 0.16), railWoodMat);
      busStrip.position.set(cageX, rowY - 0.13, rowZ);
      this.threePhaseGroup.add(busStrip);

      for (let b = 0; b < 6; b++) {
        const colX = cageX - 0.62 + b * 0.25;
        const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.09, 10), socketMat);
        holder.position.set(colX, rowY - 0.08, rowZ);
        this.threePhaseGroup.add(holder);

        const bMat = new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.05,
          roughness: 0.2,
          transparent: true,
          opacity: 0.9,
        });
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 12), bMat);
        globe.position.set(colX, rowY + 0.015, rowZ);
        this.threePhaseGroup.add(globe);
        this.bulbCageMats[row].push(bMat);
      }
    }

    // 2d. Grounded Heavy Steel Lab Riser Bench with Blue Deck & Solid Benchtop Meters
    const shelfW = 7.4;
    const shelfD = 1.38;
    const shelfX = 0.15;
    const shelfY = 2.52;
    const shelfZ = -1.62;
    const shelfTable = new THREE.Mesh(
      new THREE.BoxGeometry(shelfW, 0.14, shelfD),
      new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.42 }),
    );
    shelfTable.position.set(shelfX, shelfY, shelfZ);
    shelfTable.castShadow = true;
    shelfTable.receiveShadow = true;
    this.threePhaseGroup.add(shelfTable);

    // 4 Welded Powder-Coated Tubular Steel Legs anchored onto benchtop y=0 + rear stretcher beam
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.42 });
    const legH = shelfY - 0.07;
    for (const lx of [shelfX - shelfW * 0.5 + 0.22, shelfX + shelfW * 0.5 - 0.22]) {
      for (const lz of [shelfZ - shelfD * 0.5 + 0.18, shelfZ + shelfD * 0.5 - 0.18]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, legH, 0.12), frameMat);
        leg.position.set(lx, legH * 0.5, lz);
        leg.castShadow = true;
        this.threePhaseGroup.add(leg);

        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.22), frameMat);
        pad.position.set(lx, 0.02, lz);
        this.threePhaseGroup.add(pad);
      }
      const sideStrut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, shelfD - 0.32), frameMat);
      sideStrut.position.set(lx, 1.3, shelfZ);
      this.threePhaseGroup.add(sideStrut);
    }
    const rearBrace = new THREE.Mesh(new THREE.BoxGeometry(shelfW - 0.44, 0.1, 0.08), frameMat);
    rearBrace.position.set(shelfX, 1.45, shelfZ - shelfD * 0.5 + 0.18);
    this.threePhaseGroup.add(rearBrace);

    // 2 Portable Bakelite Analog Meter Boxes sitting atop shelf
    const makePortableMeterBox = (x: number, title: string, _canvas: HTMLCanvasElement, tex: THREE.CanvasTexture) => {
      const g = new THREE.Group();
      g.position.set(x, shelfY + 0.07, shelfZ + 0.06);
      const caseBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 0.54, 1.02),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 }),
      );
      caseBox.position.y = 0.27;
      caseBox.rotation.x = 0.22;
      caseBox.castShadow = true;
      g.add(caseBox);

      const meterFace = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.85),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      meterFace.rotation.x = -Math.PI * 0.42;
      meterFace.position.set(0, 0.56, 0.06);
      g.add(meterFace);
      tagPick(g, { kind: '3p-probe-toggle' }, `${title} (Click to switch LINE vs PHASE probe)`);
      this.interactiveObjects.push(g);
      this.threePhaseGroup.add(g);
    };

    this.portableVoltCanvas = document.createElement('canvas');
    this.portableVoltCanvas.width = 240;
    this.portableVoltCanvas.height = 176;
    this.portableVoltTex = new THREE.CanvasTexture(this.portableVoltCanvas);
    this.portableVoltTex.colorSpace = THREE.SRGBColorSpace;
    makePortableMeterBox(-1.45, 'ME Bench Voltmeter', this.portableVoltCanvas, this.portableVoltTex);

    this.portableAmpCanvas = document.createElement('canvas');
    this.portableAmpCanvas.width = 240;
    this.portableAmpCanvas.height = 176;
    this.portableAmpTex = new THREE.CanvasTexture(this.portableAmpCanvas);
    this.portableAmpTex.colorSpace = THREE.SRGBColorSpace;
    makePortableMeterBox(0.15, 'ME Bench Ammeter', this.portableAmpCanvas, this.portableAmpTex);

    // Solid Console Stand for Verification Probe Ratio Readout seated directly on blue shelf
    this.benchSummaryCanvas = document.createElement('canvas');
    this.benchSummaryCanvas.width = 360;
    this.benchSummaryCanvas.height = 148;
    this.benchSummaryTex = new THREE.CanvasTexture(this.benchSummaryCanvas);
    this.benchSummaryTex.colorSpace = THREE.SRGBColorSpace;
    const sumHousing = new THREE.Group();
    sumHousing.position.set(2.25, shelfY + 0.07, shelfZ + 0.08);
    const sumChassis = new THREE.Mesh(
      new THREE.BoxGeometry(2.58, 1.08, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
    );
    sumChassis.position.y = 0.54;
    sumChassis.castShadow = true;
    sumHousing.add(sumChassis);
    const sumScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.44, 0.96),
      new THREE.MeshBasicMaterial({ map: this.benchSummaryTex }),
    );
    sumScreen.position.set(0, 0.54, 0.185);
    sumHousing.add(sumScreen);
    tagPick(sumHousing, { kind: '3p-probe-toggle' }, 'Toggle Benchtop Probe: LINE (VL/IL) <-> PHASE (Vph/Iph)');
    this.interactiveObjects.push(sumHousing);
    this.threePhaseGroup.add(sumHousing);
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
    this.variacKnob.rotation.y = -((-135 + vNorm * 270) * Math.PI) / 180;
    this.starDeltaLever.rotation.y = cfg.connection === 'STAR' ? -0.55 : 0.55;

    this.breakers.R.rotation.x = cfg.openLines.R ? 0.55 : -0.35;
    this.breakers.Y.rotation.x = cfg.openLines.Y ? 0.55 : -0.35;
    this.breakers.B.rotation.x = cfg.openLines.B ? 0.55 : -0.35;
    this.breakers.N.rotation.x = !cfg.neutralConnected || cfg.openLines.N ? 0.55 : -0.35;

    // Rotate 3x6 red cam switch handles & glow incandescent bulbs in adjacent wire cage
    const iph = [res?.iPhase1A.mag ?? 0, res?.iPhase2A.mag ?? 0, res?.iPhase3A.mag ?? 0];
    for (let r = 0; r < 3; r++) {
      const stepsActive = cfg.loadSteps[r] ?? 3;
      const lineOpen = r === 0 ? cfg.openLines.R : r === 1 ? cfg.openLines.Y : cfg.openLines.B;
      const currentA = iph[r];
      const intensity = lineOpen || currentA < 0.05 ? 0.04 : Math.min(2.1, 0.14 + (currentA / 5.5) * 1.4);
      for (let c = 0; c < 6; c++) {
        const on = c < stepsActive;
        this.camSwitchHandles[r][c].rotation.y = on ? Math.PI / 2 : 0;
        this.bulbCageMats[r][c].emissiveIntensity = on ? intensity : 0.04;
      }
    }

    const key = [
      '3p',
      cfg.connection,
      cfg.lineVoltageRmsV,
      cfg.neutralConnected,
      cfg.unbalanceFactorR,
      cfg.loadSteps.join(','),
      cfg.meterProbeMode,
      cfg.openLines.R,
      cfg.openLines.Y,
      cfg.openLines.B,
      cfg.openLines.N,
      res?.vPhaseRnV.toFixed(1),
      res?.iLineRA.mag.toFixed(2),
      res?.iNeutralA.mag.toFixed(2),
    ].join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;

    const meters: Array<[string, number, number, string]> = [
      ['V_R', res?.vPhaseRnV ?? 0, 450, '#b91c1c'],
      ['A_R', res?.iLineRA.mag ?? 0, 15, '#b91c1c'],
      ['V_Y', res?.vPhaseYnV ?? 0, 450, '#a16207'],
      ['A_Y', res?.iLineYA.mag ?? 0, 15, '#a16207'],
      ['V_B', res?.vPhaseBnV ?? 0, 450, '#1d4ed8'],
      ['A_B', res?.iLineBA.mag ?? 0, 15, '#1d4ed8'],
    ];
    meters.forEach(([title, val, maxVal, color], idx) => {
      const unit = title.startsWith('V') ? 'V' : 'A';
      drawAnalogMeter(
        this.panelMeterCanvases[idx],
        title,
        `${val.toFixed(unit === 'V' ? 0 : 1)}${unit}`,
        val / maxVal,
        color,
      );
      this.panelMeterTexs[idx].needsUpdate = true;
    });

    const isLine = cfg.meterProbeMode === 'LINE';
    const portVolt = isLine ? (res?.vLineRyV ?? 0) : (res?.vPhaseRnV ?? 0);
    const portAmp = isLine ? (res?.iLineRA.mag ?? 0) : (res?.iPhase1A.mag ?? 0);
    drawAnalogMeter(
      this.portableVoltCanvas,
      isLine ? 'AC V_L' : 'AC V_ph',
      `${portVolt.toFixed(1)} V`,
      portVolt / 500,
      '#b91c1c',
    );
    this.portableVoltTex.needsUpdate = true;

    drawAnalogMeter(
      this.portableAmpCanvas,
      isLine ? 'AC I_L' : 'AC I_ph',
      `${portAmp.toFixed(2)} A`,
      portAmp / 16,
      '#1d4ed8',
    );
    this.portableAmpTex.needsUpdate = true;

    drawScreen(
      this.benchSummaryCanvas,
      `${cfg.connection} · PROBE: ${cfg.meterProbeMode} (CLICK)`,
      `VL/Vph=${(res?.lineToPhaseVoltageRatio ?? 0).toFixed(3)} · IL/Iph=${(res?.lineToPhaseCurrentRatio ?? 0).toFixed(3)}`,
      `I_N=${(res?.iNeutralA.mag ?? 0).toFixed(2)}A · P=${(res?.totalActivePowerW ?? 0).toFixed(0)}W`,
      '#22e56b',
    );
    this.benchSummaryTex.needsUpdate = true;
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
    this.panelMeterTexs.forEach((t) => t.dispose());
    this.portableVoltTex.dispose();
    this.portableAmpTex.dispose();
    this.benchSummaryTex.dispose();
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) {
        mat.forEach((x) => {
          (x as THREE.MeshBasicMaterial).map?.dispose();
          x.dispose();
        });
      } else if (mat) {
        (mat as THREE.MeshBasicMaterial).map?.dispose();
        mat.dispose();
      }
    });
  }
}
