import * as THREE from 'three';
import type { DmmMode, DmmReading, SupplyState, TerminalRef, TransientSolution } from '@techne/engine';
import type { DmmConfig, FgenConfig, PsuConfig } from '../data/experiments.js';
import type { ChassisObstacle, WireTerminalPose } from './wireRouter.js';

export type InstrumentControlAction =
  | { kind: 'psu-power'; ch: 'ch1' | 'ch2' }
  | { kind: 'psu-display'; ch: 'ch1' | 'ch2' }
  | { kind: 'psu-ref'; ch: 'ch1' | 'ch2' }
  | { kind: 'psu-fuse'; ch: 'ch1' | 'ch2' }
  | { kind: 'psu-knob'; ch: 'ch1' | 'ch2'; param: 'coarseV' | 'fineV' | 'currentLimitA' }
  | { kind: 'dmm-dial' }
  | { kind: 'terminal'; terminal: TerminalRef };

const DMM_MODE_ORDER: DmmMode[] = [
  'OFF',
  'DC_VOLTS',
  'AC_VOLTS',
  'DC_UA',
  'DC_MA',
  'DC_10A',
  'OHMS',
  'DIODE',
];

const knobAngle = (val: number, min: number, max: number) => {
  const norm = Math.max(0, Math.min(1, (val - min) / (max - min)));
  // Inverted Z rotation for front-facing knobs: left (-135deg) to right (+135deg)
  return -((-135 + norm * 270) * Math.PI) / 180;
};

function makePsuFaceplateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const ctx = c.getContext('2d')!;

  // Matte light warm-grey anodized steel face
  ctx.fillStyle = '#c8cbd0';
  ctx.fillRect(0, 0, 1024, 640);

  // Subtle metallic grain
  ctx.fillStyle = 'rgba(0,0,0,0.03)';
  for (let i = 0; i < 640; i += 3) {
    ctx.fillRect(0, i, 1024, 1);
  }

  // Top header band
  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 26px "IBM Plex Sans", sans-serif';
  ctx.fillText('physitech', 30, 52);

  ctx.fillStyle = '#111827';
  ctx.font = '600 22px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DC REGULATED DUAL POWER SUPPLY   PHY 8240D', 548, 52);

  // Left utility column lines
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 74, 128, 540);

  // CH1 & CH2 frames
  const drawChannelFrame = (x0: number, title: string) => {
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x0, 74, 412, 540);

    // Output binding post lower sub-frame
    ctx.strokeRect(x0 + 18, 430, 232, 168);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 18px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x0 + 22, 104);

    ctx.font = '600 15px "IBM Plex Sans", sans-serif';
    ctx.fillText('VOLTS', x0 + 24, 294);
    ctx.fillText('AMPS', x0 + 24, 378);
    ctx.fillText('INT', x0 + 114, 294);
    ctx.fillText('EXT', x0 + 114, 378);

    ctx.textAlign = 'center';
    ctx.fillText('VOLTAGE', x0 + 332, 110);
    ctx.font = '500 13px "IBM Plex Sans", sans-serif';
    ctx.fillText('COARSE', x0 + 332, 130);
    ctx.fillText('FINE', x0 + 332, 298);
    ctx.fillText('CURRENT LIMIT', x0 + 332, 464);

    ctx.font = 'bold 22px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = '#111827';
    ctx.fillText('-', x0 + 78, 578);
    ctx.fillStyle = '#b91c1c';
    ctx.fillText('+', x0 + 186, 578);
  };

  drawChannelFrame(160, 'CH 1');
  drawChannelFrame(590, 'CH 2');

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 14px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FUSE BLOWN', 82, 132);
  ctx.fillText('FUSE', 82, 260);
  ctx.fillText('POWER', 82, 470);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeLouverTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4d6d8';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#272b33';
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 10; col++) {
      ctx.fillRect(90 + col * 14, 65 + row * 28, 7, 16);
      ctx.fillRect(280 + col * 14, 65 + row * 28, 7, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawLedCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  unit: string,
  powerOn: boolean,
  fuseBlown: boolean,
  ccMode: boolean,
) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#070b08';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#1a241d';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  if (!powerOn) {
    ctx.fillStyle = '#17261c';
    ctx.font = '700 66px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('88.8', canvas.width - 36, 78);
    return;
  }

  ctx.fillStyle = fuseBlown ? '#ff385c' : '#22e56b';
  ctx.shadowColor = fuseBlown ? 'rgba(255,56,92,0.75)' : 'rgba(34,229,107,0.7)';
  ctx.shadowBlur = 14;
  ctx.font = '700 64px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(text, canvas.width - 36, 76);

  ctx.shadowBlur = 0;
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText(unit, canvas.width - 10, 76);

  if (ccMode) {
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 18px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CC', 12, 26);
  }
}

function drawDmmLcd(
  canvas: HTMLCanvasElement,
  mode: DmmMode,
  text: string,
  fuseBlown: boolean,
) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7b8c72';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#252a23';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

  ctx.fillStyle = '#162019';
  ctx.font = '600 24px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(mode, 18, 36);

  ctx.fillStyle = fuseBlown ? '#7f1d1d' : '#09110b';
  ctx.font = '700 62px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(mode === 'OFF' ? '' : text, canvas.width - 16, 96, canvas.width - 32);
}

function makeFlutedKnob(color: number, radius = 0.145, depth = 0.14): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.9, radius, depth, 18),
    new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.08 }),
  );
  body.rotation.x = Math.PI / 2;
  body.position.z = depth * 0.5;
  body.castShadow = true;
  g.add(body);

  const marker = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, radius * 0.88, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 }),
  );
  marker.position.set(0, radius * 0.46, depth + 0.008);
  g.add(marker);
  return g;
}

function makeBindingPost(color: number): THREE.Group {
  const g = new THREE.Group();
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.095, 0.08, 12),
    new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.15 }),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.z = 0.04;
  g.add(collar);

  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.062, 0.13, 12),
    new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.82 }),
  );
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.12;
  g.add(tip);
  return g;
}

function makeFgenCroFaceplateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 320;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#18212e';
  ctx.fillRect(0, 0, 768, 320);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 748, 300);

  // Left section divider (FGEN vs CRO)
  ctx.strokeStyle = '#293548';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(310, 22);
  ctx.lineTo(310, 298);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "IBM Plex Sans", sans-serif';
  ctx.fillText('FGEN · FUNCTION GENERATOR', 28, 44);
  ctx.fillText('DUAL-TRACE CRO · 20 MHz', 336, 44);

  ctx.fillStyle = '#64748b';
  ctx.font = '700 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SIG+', 82, 224);
  ctx.fillText('GND', 184, 224);
  ctx.fillText('CH1', 490, 224);
  ctx.fillText('CH2', 596, 224);
  ctx.fillText('GND', 704, 224);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawFgenCroScreen(
  canvas: HTMLCanvasElement,
  fgen?: FgenConfig,
  transient?: TransientSolution | null,
  terminalToNet?: Record<string, string>,
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#07130d';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(52, 211, 153, 0.22)';
  ctx.lineWidth = 1;
  for (let gx = 1; gx < 8; gx++) {
    const x = (gx / 8) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let gy = 1; gy < 6; gy++) {
    const y = (gy / 6) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const ch1Net = terminalToNet?.['CRO:CH1'];
  const ch2Net = terminalToNet?.['CRO:CH2'];
  const gndNet = terminalToNet?.['CRO:GND'];
  const rawSamples = transient?.samples ?? [];
  const samples = rawSamples.length >= 60 ? rawSamples.slice(Math.floor(rawSamples.length * 0.55)) : rawSamples;
  const ch1 =
    ch1Net && gndNet ? samples.map((s) => (s.nodeVoltages[ch1Net] ?? 0) - (s.nodeVoltages[gndNet] ?? 0)) : [];
  const ch2 =
    ch2Net && gndNet ? samples.map((s) => (s.nodeVoltages[ch2Net] ?? 0) - (s.nodeVoltages[gndNet] ?? 0)) : [];

  const drawTrace = (trace: number[], color: string) => {
    if (trace.length < 2) return;
    let maxAbs = 0.01;
    for (const v of trace) maxAbs = Math.max(maxAbs, Math.abs(v));
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < trace.length; i++) {
      const x = (i / (trace.length - 1)) * w;
      const y = h * 0.5 - (trace[i] / maxAbs) * (h * 0.36);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  if (ch1.length >= 2) drawTrace(ch1, '#34d399');
  if (ch2.length >= 2) drawTrace(ch2, '#fbbf24');

  ctx.fillStyle = '#a7f3d0';
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    fgen?.enabled ? `SINE ${fgen.amplitudeMv}mV ${fgen.frequencyHz}Hz` : 'FGEN STANDBY',
    10,
    24,
  );
}

function tagAction(obj: THREE.Object3D, action: InstrumentControlAction, label: string) {
  obj.traverse((child) => {
    child.userData.instrumentAction = action;
    child.userData.hoverLabel = label;
  });
}

export class HardwareInstruments3D {
  readonly group = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];
  readonly terminalAnchors = new Map<TerminalRef, THREE.Object3D>();
  private readonly terminalKind = new Map<TerminalRef, 'psu' | 'dmm' | 'fgenCro'>();

  private readonly psuRoot = new THREE.Group();
  private readonly dmmRoot = new THREE.Group();
  private readonly fgenCroRoot = new THREE.Group();
  private readonly psuBodyBox: THREE.Mesh;
  private readonly dmmHolsterBox: THREE.Mesh;
  private readonly fgenCroBox: THREE.Mesh;

  private readonly psuFaceTex: THREE.CanvasTexture;
  private readonly psuLouverTex: THREE.CanvasTexture;
  private readonly fgenCroFaceTex: THREE.CanvasTexture;
  private readonly ch1LedCanvas: HTMLCanvasElement;
  private readonly ch2LedCanvas: HTMLCanvasElement;
  private readonly ch1LedTex: THREE.CanvasTexture;
  private readonly ch2LedTex: THREE.CanvasTexture;

  private readonly dmmLcdCanvas: HTMLCanvasElement;
  private readonly dmmLcdTex: THREE.CanvasTexture;
  private readonly dmmDialGroup: THREE.Group;

  private readonly fgenCroCrtCanvas: HTMLCanvasElement;
  private readonly fgenCroCrtTex: THREE.CanvasTexture;

  private readonly fuseLampMat: THREE.MeshStandardMaterial;
  private readonly ch1PowerToggle: THREE.Object3D;
  private readonly ch1DispToggle: THREE.Object3D;
  private readonly ch2DispToggle: THREE.Object3D;

  private readonly knobs: {
    ch1: { coarseV: THREE.Object3D; fineV: THREE.Object3D; currentLimitA: THREE.Object3D };
    ch2: { coarseV: THREE.Object3D; fineV: THREE.Object3D; currentLimitA: THREE.Object3D };
  };

  private lastStateKey = '';

  constructor() {
    this.group.name = 'BenchInstruments3D';

    // ── 1. Physitech PHY 8240D Dual DC Power Supply ──────────────────────
    const psuRoot = this.psuRoot;
    psuRoot.position.set(-5.2, 0, -0.95);
    psuRoot.rotation.y = 0.24;
    this.group.add(psuRoot);

    const chassisW = 3.9;
    const chassisH = 2.32;
    const chassisD = 2.6;

    this.psuLouverTex = makeLouverTexture();
    const coverMat = new THREE.MeshStandardMaterial({
      map: this.psuLouverTex,
      roughness: 0.42,
      metalness: 0.25,
    });
    const bodyBox = new THREE.Mesh(new THREE.BoxGeometry(chassisW, chassisH, chassisD), coverMat);
    this.psuBodyBox = bodyBox;
    bodyBox.position.set(0, chassisH * 0.5 + 0.08, 0);
    bodyBox.castShadow = true;
    bodyBox.receiveShadow = true;
    psuRoot.add(bodyBox);

    // Dark bezel frame around faceplate
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(chassisW + 0.06, chassisH + 0.06, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.65, metalness: 0.2 }),
    );
    bezel.position.set(0, chassisH * 0.5 + 0.08, chassisD * 0.5 + 0.02);
    psuRoot.add(bezel);

    // Front Faceplate textured panel
    const faceW = chassisW - 0.1;
    const faceH = chassisH - 0.1;
    const faceCenterY = chassisH * 0.5 + 0.08;
    const mapX = (px: number) => (px / 1024 - 0.5) * faceW;
    const mapY = (py: number) => (0.5 - py / 640) * faceH + faceCenterY;

    this.psuFaceTex = makePsuFaceplateTexture();
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(faceW, faceH),
      new THREE.MeshStandardMaterial({ map: this.psuFaceTex, roughness: 0.52, metalness: 0.1 }),
    );
    face.position.set(0, faceCenterY, chassisD * 0.5 + 0.065);
    psuRoot.add(face);

    const zFront = chassisD * 0.5 + 0.07;

    // FUSE BLOWN jewel lamp + Fuse reset cap + Main POWER switch (x = 82px center)
    this.fuseLampMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 0.1,
      roughness: 0.22,
    });
    const fuseLamp = new THREE.Mesh(new THREE.SphereGeometry(0.082, 16, 12), this.fuseLampMat);
    fuseLamp.position.set(mapX(82), mapY(182), zFront);
    psuRoot.add(fuseLamp);

    const fuseCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.076, 0.076, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }),
    );
    fuseCap.rotation.x = Math.PI / 2;
    fuseCap.position.set(mapX(82), mapY(310), zFront + 0.04);
    tagAction(fuseCap, { kind: 'psu-fuse', ch: 'ch1' }, 'PHY8240D Fuse Reset Cap');
    this.interactiveObjects.push(fuseCap);
    psuRoot.add(fuseCap);

    this.ch1PowerToggle = new THREE.Group();
    const pwrBat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.024, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.9 }),
    );
    pwrBat.rotation.x = Math.PI / 2;
    pwrBat.position.z = 0.1;
    this.ch1PowerToggle.add(pwrBat);
    this.ch1PowerToggle.position.set(mapX(82), mapY(525), zFront);
    tagAction(this.ch1PowerToggle, { kind: 'psu-power', ch: 'ch1' }, 'PHY8240D Main POWER Switch');
    this.interactiveObjects.push(this.ch1PowerToggle);
    psuRoot.add(this.ch1PowerToggle);

    // 7-Segment LED canvases
    this.ch1LedCanvas = document.createElement('canvas');
    this.ch1LedCanvas.width = 256;
    this.ch1LedCanvas.height = 104;
    this.ch1LedTex = new THREE.CanvasTexture(this.ch1LedCanvas);
    this.ch1LedTex.colorSpace = THREE.SRGBColorSpace;

    this.ch2LedCanvas = document.createElement('canvas');
    this.ch2LedCanvas.width = 256;
    this.ch2LedCanvas.height = 104;
    this.ch2LedTex = new THREE.CanvasTexture(this.ch2LedCanvas);
    this.ch2LedTex.colorSpace = THREE.SRGBColorSpace;

    const makeChannelHardware = (
      x0Px: number,
      ch: 'ch1' | 'ch2',
      ledTex: THREE.CanvasTexture,
    ) => {
      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(0.84, 0.36),
        new THREE.MeshBasicMaterial({ map: ledTex }),
      );
      scr.position.set(mapX(x0Px + 132), mapY(188), zFront + 0.005);
      psuRoot.add(scr);

      const dispSwitch = new THREE.Group();
      const bat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.02, 0.18, 10),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.88 }),
      );
      bat.rotation.x = Math.PI / 2;
      bat.position.z = 0.08;
      dispSwitch.add(bat);
      dispSwitch.position.set(mapX(x0Px + 48), mapY(332), zFront);
      tagAction(dispSwitch, { kind: 'psu-display', ch }, `${ch.toUpperCase()} VOLTS / AMPS Toggle`);
      this.interactiveObjects.push(dispSwitch);
      psuRoot.add(dispSwitch);

      const kCoarse = makeFlutedKnob(0x788290, 0.145, 0.14);
      kCoarse.position.set(mapX(x0Px + 332), mapY(196), zFront);
      tagAction(kCoarse, { kind: 'psu-knob', ch, param: 'coarseV' }, `${ch.toUpperCase()} VOLTAGE COARSE (Drag)`);
      this.interactiveObjects.push(kCoarse);
      psuRoot.add(kCoarse);

      const kFine = makeFlutedKnob(0xe5dec5, 0.135, 0.14);
      kFine.position.set(mapX(x0Px + 332), mapY(362), zFront);
      tagAction(kFine, { kind: 'psu-knob', ch, param: 'fineV' }, `${ch.toUpperCase()} VOLTAGE FINE (Drag)`);
      this.interactiveObjects.push(kFine);
      psuRoot.add(kFine);

      const kLimit = makeFlutedKnob(0xe5dec5, 0.135, 0.14);
      kLimit.position.set(mapX(x0Px + 332), mapY(528), zFront);
      tagAction(
        kLimit,
        { kind: 'psu-knob', ch, param: 'currentLimitA' },
        `${ch.toUpperCase()} CURRENT LIMIT (Drag)`,
      );
      this.interactiveObjects.push(kLimit);
      psuRoot.add(kLimit);

      const negTerm = (ch === 'ch1' ? 'PHY8240D:CH1-' : 'PHY8240D:CH2-') as TerminalRef;
      const posTerm = (ch === 'ch1' ? 'PHY8240D:CH1+' : 'PHY8240D:CH2+') as TerminalRef;

      const negPost = makeBindingPost(0x111827);
      negPost.position.set(mapX(x0Px + 78), mapY(512), zFront);
      tagAction(negPost, { kind: 'terminal', terminal: negTerm }, `${negTerm} Output Post`);
      this.interactiveObjects.push(negPost);
      psuRoot.add(negPost);
      const negAnchor = new THREE.Object3D();
      negAnchor.position.set(0, 0, 0.17);
      negPost.add(negAnchor);
      this.terminalAnchors.set(negTerm, negAnchor);
      this.terminalKind.set(negTerm, 'psu');

      const posPost = makeBindingPost(0xdc2626);
      posPost.position.set(mapX(x0Px + 186), mapY(512), zFront);
      tagAction(posPost, { kind: 'terminal', terminal: posTerm }, `${posTerm} Output Post`);
      this.interactiveObjects.push(posPost);
      psuRoot.add(posPost);
      const posAnchor = new THREE.Object3D();
      posAnchor.position.set(0, 0, 0.17);
      posPost.add(posAnchor);
      this.terminalAnchors.set(posTerm, posAnchor);
      this.terminalKind.set(posTerm, 'psu');

      return { dispSwitch, kCoarse, kFine, kLimit };
    };

    const ch1Hw = makeChannelHardware(160, 'ch1', this.ch1LedTex);
    const ch2Hw = makeChannelHardware(590, 'ch2', this.ch2LedTex);
    this.ch1DispToggle = ch1Hw.dispSwitch;
    this.ch2DispToggle = ch2Hw.dispSwitch;
    this.knobs = {
      ch1: { coarseV: ch1Hw.kCoarse, fineV: ch1Hw.kFine, currentLimitA: ch1Hw.kLimit },
      ch2: { coarseV: ch2Hw.kCoarse, fineV: ch2Hw.kFine, currentLimitA: ch2Hw.kLimit },
    };

    // ── 2. Digital Multimeter Twin ────────────────────────────────────────
    const dmmRoot = this.dmmRoot;
    dmmRoot.position.set(4.65, 0.02, 0.55);
    dmmRoot.rotation.y = -0.28;
    this.group.add(dmmRoot);

    const holster = new THREE.Mesh(
      new THREE.BoxGeometry(1.92, 0.44, 2.86),
      new THREE.MeshStandardMaterial({ color: 0xe58e09, roughness: 0.68, metalness: 0.05 }),
    );
    this.dmmHolsterBox = holster;
    holster.position.set(0, 0.22, 0);
    holster.castShadow = true;
    holster.receiveShadow = true;
    dmmRoot.add(holster);

    const dmmBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.66, 0.48, 2.58),
      new THREE.MeshStandardMaterial({ color: 0x1a1f27, roughness: 0.55, metalness: 0.12 }),
    );
    dmmBody.position.set(0, 0.24, 0);
    dmmBody.castShadow = true;
    dmmRoot.add(dmmBody);

    this.dmmLcdCanvas = document.createElement('canvas');
    this.dmmLcdCanvas.width = 320;
    this.dmmLcdCanvas.height = 128;
    this.dmmLcdTex = new THREE.CanvasTexture(this.dmmLcdCanvas);
    this.dmmLcdTex.colorSpace = THREE.SRGBColorSpace;

    const lcdMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.36, 0.56),
      new THREE.MeshBasicMaterial({ map: this.dmmLcdTex }),
    );
    lcdMesh.rotation.x = -Math.PI / 2;
    lcdMesh.position.set(0, 0.485, -0.78);
    dmmRoot.add(lcdMesh);

    this.dmmDialGroup = new THREE.Group();
    this.dmmDialGroup.position.set(0, 0.485, 0.18);
    const dialBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.48, 0.1, 24),
      new THREE.MeshStandardMaterial({ color: 0x2a313c, roughness: 0.4 }),
    );
    dialBase.position.y = 0.05;
    this.dmmDialGroup.add(dialBase);

    const dialRidge = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.07, 0.84),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 }),
    );
    dialRidge.position.set(0, 0.11, 0);
    this.dmmDialGroup.add(dialRidge);

    const dialPtr = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.08, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }),
    );
    dialPtr.position.set(0, 0.12, -0.26);
    this.dmmDialGroup.add(dialPtr);

    tagAction(this.dmmDialGroup, { kind: 'dmm-dial' }, 'DMM Range Selector (Click to cycle)');
    this.interactiveObjects.push(this.dmmDialGroup);
    dmmRoot.add(this.dmmDialGroup);

    const makeDmmJack = (x: number, color: number, term: TerminalRef, label: string) => {
      const g = new THREE.Group();
      g.position.set(x, 0.485, 1.02);
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16),
        new THREE.MeshStandardMaterial({ color, roughness: 0.35 }),
      );
      ring.position.y = 0.02;
      g.add(ring);
      const bore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12),
        new THREE.MeshStandardMaterial({ color: 0x090b0f, metalness: 0.6 }),
      );
      bore.position.y = 0.025;
      g.add(bore);

      tagAction(g, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(g);
      dmmRoot.add(g);

      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0.05, 0);
      g.add(anchor);
      this.terminalAnchors.set(term, anchor);
      this.terminalKind.set(term, 'dmm');
    };

    makeDmmJack(-0.48, 0xdc2626, 'DMM:10A', 'DMM 10A Fused Socket');
    makeDmmJack(0.0, 0xdc2626, 'DMM:VOmA', 'DMM VΩmA Socket');
    makeDmmJack(0.48, 0x111827, 'DMM:COM', 'DMM COM Socket');

    // ── 3. Combined Function Generator & Dual-Trace CRO Rack Unit ──────
    const fgenCroRoot = this.fgenCroRoot;
    fgenCroRoot.position.set(-0.1, 0, -2.35);
    fgenCroRoot.visible = false;
    this.group.add(fgenCroRoot);

    const rackW = 3.3;
    const rackH = 1.35;
    const rackD = 1.55;
    const rackChassis = new THREE.Mesh(
      new THREE.BoxGeometry(rackW, rackH, rackD),
      new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.45, metalness: 0.25 }),
    );
    rackChassis.position.set(0, rackH * 0.5 + 0.06, 0);
    rackChassis.castShadow = true;
    rackChassis.receiveShadow = true;
    fgenCroRoot.add(rackChassis);
    this.fgenCroBox = rackChassis;

    this.fgenCroFaceTex = makeFgenCroFaceplateTexture();
    const rackFace = new THREE.Mesh(
      new THREE.PlaneGeometry(rackW - 0.08, rackH - 0.08),
      new THREE.MeshStandardMaterial({ map: this.fgenCroFaceTex, roughness: 0.42, metalness: 0.12 }),
    );
    const rackFrontZ = rackD * 0.5 + 0.01;
    rackFace.position.set(0, rackH * 0.5 + 0.06, rackFrontZ);
    fgenCroRoot.add(rackFace);

    this.fgenCroCrtCanvas = document.createElement('canvas');
    this.fgenCroCrtCanvas.width = 360;
    this.fgenCroCrtCanvas.height = 180;
    drawFgenCroScreen(this.fgenCroCrtCanvas);
    this.fgenCroCrtTex = new THREE.CanvasTexture(this.fgenCroCrtCanvas);
    this.fgenCroCrtTex.colorSpace = THREE.SRGBColorSpace;
    const crtMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.32, 0.62),
      new THREE.MeshBasicMaterial({ map: this.fgenCroCrtTex }),
    );
    crtMesh.position.set(0.76, 0.84, rackFrontZ + 0.01);
    fgenCroRoot.add(crtMesh);

    const fgenAmpKnob = makeFlutedKnob(0x64748b, 0.12, 0.12);
    fgenAmpKnob.position.set(-1.12, 0.84, rackFrontZ);
    fgenCroRoot.add(fgenAmpKnob);

    const makeRackTerminal = (x: number, color: number, term: TerminalRef, label: string) => {
      const post = makeBindingPost(color);
      post.position.set(x, 0.34, rackFrontZ);
      tagAction(post, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(post);
      fgenCroRoot.add(post);

      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0, 0.17);
      post.add(anchor);
      this.terminalAnchors.set(term, anchor);
      this.terminalKind.set(term, 'fgenCro');
    };

    makeRackTerminal(-1.32, 0xdc2626, 'FGEN:SIG+', 'Function Gen SIG+ Terminal');
    makeRackTerminal(-0.88, 0x111827, 'FGEN:GND', 'Function Gen GND Terminal');
    makeRackTerminal(0.42, 0x10b981, 'CRO:CH1', 'CRO Channel 1 Input');
    makeRackTerminal(0.88, 0xf59e0b, 'CRO:CH2', 'CRO Channel 2 Input');
    makeRackTerminal(1.34, 0x111827, 'CRO:GND', 'CRO Ground Reference');
  }

  sync(
    psu: PsuConfig,
    dmm: DmmConfig,
    ch1State: SupplyState | null,
    ch2State: SupplyState | null,
    dmmReading: DmmReading | null,
    fgen?: FgenConfig,
    transient?: TransientSolution | null,
    terminalToNet?: Record<string, string>,
  ) {
    // Rotate knobs & toggle switches smoothly
    this.knobs.ch1.coarseV.rotation.z = knobAngle(psu.ch1.coarseV, 0, 30);
    this.knobs.ch1.fineV.rotation.z = knobAngle(psu.ch1.fineV, 0, 1);
    this.knobs.ch1.currentLimitA.rotation.z = knobAngle(psu.ch1.currentLimitA, 0.05, 1.5);

    this.knobs.ch2.coarseV.rotation.z = knobAngle(psu.ch2.coarseV, 0, 30);
    this.knobs.ch2.fineV.rotation.z = knobAngle(psu.ch2.fineV, 0, 1);
    this.knobs.ch2.currentLimitA.rotation.z = knobAngle(psu.ch2.currentLimitA, 0.05, 1.5);

    this.ch1PowerToggle.rotation.x = psu.ch1.powerOn ? -0.45 : 0.45;
    this.ch1DispToggle.rotation.x = psu.ch1.displayMode === 'VOLTS' ? -0.45 : 0.45;
    this.ch2DispToggle.rotation.x = psu.ch2.displayMode === 'VOLTS' ? -0.45 : 0.45;

    const anyPsuFuse = psu.ch1.fuseBlown || psu.ch2.fuseBlown || Boolean(ch1State?.fuseBlown) || Boolean(ch2State?.fuseBlown);
    this.fuseLampMat.emissiveIntensity = anyPsuFuse ? 1.8 : 0.08;

    const modeIdx = Math.max(0, DMM_MODE_ORDER.indexOf(dmm.mode));
    this.dmmDialGroup.rotation.y = (-modeIdx * Math.PI) / 4;

    const ch1Text =
      psu.ch1.displayMode === 'AMPS'
        ? Math.abs(ch1State?.outputCurrentA ?? 0).toFixed(2)
        : (ch1State ? Math.abs(ch1State.terminalVoltageV) : psu.ch1.coarseV + psu.ch1.fineV).toFixed(1);
    const ch2Text =
      psu.ch2.displayMode === 'AMPS'
        ? Math.abs(ch2State?.outputCurrentA ?? 0).toFixed(2)
        : (ch2State ? Math.abs(ch2State.terminalVoltageV) : psu.ch2.coarseV + psu.ch2.fineV).toFixed(1);

    const dmmValText = dmmReading?.fuseBlown
      ? 'FUSE'
      : dmmReading
        ? `${dmmReading.value.toFixed(Math.abs(dmmReading.value) < 10 ? 2 : 1)} ${dmmReading.unit}`
        : '0.00';

    const ch2Net = terminalToNet?.['CRO:CH2'];
    const ch2Samples = transient?.samples ?? [];
    const croCh2First = ch2Net ? ch2Samples[10]?.nodeVoltages[ch2Net] ?? 0 : 0;
    const croCh2Mid = ch2Net
      ? ch2Samples[Math.floor(ch2Samples.length * 0.45)]?.nodeVoltages[ch2Net] ?? 0
      : 0;

    const stateKey = [
      psu.ch1.powerOn,
      psu.ch1.displayMode,
      psu.ch1.fuseBlown,
      ch1State?.mode,
      ch1Text,
      psu.ch2.powerOn,
      psu.ch2.displayMode,
      psu.ch2.fuseBlown,
      ch2State?.mode,
      ch2Text,
      dmm.mode,
      dmm.fuseBlown,
      dmmValText,
      fgen?.enabled ?? false,
      fgen?.amplitudeMv ?? 0,
      fgen?.frequencyHz ?? 0,
      croCh2First.toFixed(2),
      croCh2Mid.toFixed(2),
    ].join('|');

    if (stateKey !== this.lastStateKey) {
      this.lastStateKey = stateKey;
      drawLedCanvas(
        this.ch1LedCanvas,
        psu.ch1.fuseBlown ? 'FUS' : ch1Text,
        psu.ch1.displayMode === 'AMPS' ? 'A' : 'V',
        psu.ch1.powerOn,
        psu.ch1.fuseBlown || Boolean(ch1State?.fuseBlown),
        psu.ch1.powerOn && ch1State?.mode === 'CC',
      );
      this.ch1LedTex.needsUpdate = true;

      drawLedCanvas(
        this.ch2LedCanvas,
        psu.ch2.fuseBlown ? 'FUS' : ch2Text,
        psu.ch2.displayMode === 'AMPS' ? 'A' : 'V',
        psu.ch2.powerOn,
        psu.ch2.fuseBlown || Boolean(ch2State?.fuseBlown),
        psu.ch2.powerOn && ch2State?.mode === 'CC',
      );
      this.ch2LedTex.needsUpdate = true;

      drawDmmLcd(
        this.dmmLcdCanvas,
        dmm.mode,
        dmmValText,
        dmm.fuseBlown || Boolean(dmmReading?.fuseBlown),
      );
      this.dmmLcdTex.needsUpdate = true;

      if (this.fgenCroRoot.visible) {
        drawFgenCroScreen(this.fgenCroCrtCanvas, fgen, transient, terminalToNet);
        this.fgenCroCrtTex.needsUpdate = true;
      }
    }
  }

  setStageLayout(
    benchType:
      | 'optics'
      | 'optics_microscope'
      | 'optics_laser'
      | 'optics_planck'
      | 'sensor_pt100'
      | 'sensor_hall'
      | 'sensor_ultrasonic'
      | 'em_sem'
      | 'em_tem'
      | 'breadboard'
      | 'ac_rlc'
      | 'three_phase'
      | 'transformer'
      | 'dc_machine',
    showFgenCro = false,
  ) {
    const showDcGear = benchType === 'optics' || benchType === 'breadboard';
    this.psuRoot.visible = showDcGear;
    this.dmmRoot.visible = showDcGear;
    this.fgenCroRoot.visible = benchType === 'breadboard' && showFgenCro;
    if (benchType === 'optics') {
      this.psuRoot.position.set(-3.75, 0, -0.35);
      this.psuRoot.rotation.y = 0.22;
      this.dmmRoot.position.set(4.55, 0.02, 0.25);
      this.dmmRoot.rotation.y = -0.28;
    } else {
      this.psuRoot.position.set(-5.2, 0, -0.95);
      this.psuRoot.rotation.y = 0.24;
      this.dmmRoot.position.set(4.65, 0.02, 0.55);
      this.dmmRoot.rotation.y = -0.28;
    }
    this.group.updateMatrixWorld(true);
  }

  getTerminalPoses(): Map<TerminalRef, WireTerminalPose> {
    this.group.updateMatrixWorld(true);
    const out = new Map<TerminalRef, WireTerminalPose>();
    const psuQuat = new THREE.Quaternion();
    const dmmQuat = new THREE.Quaternion();
    const fgenCroQuat = new THREE.Quaternion();
    this.psuRoot.getWorldQuaternion(psuQuat);
    this.dmmRoot.getWorldQuaternion(dmmQuat);
    this.fgenCroRoot.getWorldQuaternion(fgenCroQuat);

    this.terminalAnchors.forEach((anchor, term) => {
      const kind = this.terminalKind.get(term);
      if (kind === 'psu' && !this.psuRoot.visible) return;
      if (kind === 'dmm' && !this.dmmRoot.visible) return;
      if (kind === 'fgenCro' && !this.fgenCroRoot.visible) return;

      const pos = anchor.getWorldPosition(new THREE.Vector3());
      const normal =
        kind === 'psu'
          ? new THREE.Vector3(0, -0.05, 1).applyQuaternion(psuQuat).normalize()
          : kind === 'fgenCro'
            ? new THREE.Vector3(0, -0.05, 1).applyQuaternion(fgenCroQuat).normalize()
            : new THREE.Vector3(0, 0.92, 0.35).applyQuaternion(dmmQuat).normalize();
      out.set(term, { position: pos, normal, isBreadboard: false });
    });
    return out;
  }

  getObstacles(): ChassisObstacle[] {
    this.group.updateMatrixWorld(true);
    const obstacles: ChassisObstacle[] = [];
    if (this.psuRoot.visible) {
      obstacles.push({
        id: 'PHY8240D',
        box: new THREE.Box3().setFromObject(this.psuBodyBox),
        allowTopPass: false,
      });
    }
    if (this.dmmRoot.visible) {
      obstacles.push({
        id: 'DMM',
        box: new THREE.Box3().setFromObject(this.dmmHolsterBox),
        allowTopPass: false,
      });
    }
    if (this.fgenCroRoot.visible) {
      obstacles.push({
        id: 'FGEN_CRO',
        box: new THREE.Box3().setFromObject(this.fgenCroBox),
        allowTopPass: false,
      });
    }
    return obstacles;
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

  getTerminalWorldPosition(term: TerminalRef, target = new THREE.Vector3()): THREE.Vector3 | null {
    const anchor = this.terminalAnchors.get(term);
    if (!anchor) return null;
    anchor.updateWorldMatrix(true, false);
    return anchor.getWorldPosition(target);
  }

  dispose() {
    this.psuFaceTex.dispose();
    this.psuLouverTex.dispose();
    this.fgenCroFaceTex.dispose();
    this.fgenCroCrtTex.dispose();
    this.ch1LedTex.dispose();
    this.ch2LedTex.dispose();
    this.dmmLcdTex.dispose();
  }
}

export function cycleDmmMode(current: DmmMode): DmmMode {
  const idx = DMM_MODE_ORDER.indexOf(current);
  return DMM_MODE_ORDER[(idx + 1) % DMM_MODE_ORDER.length];
}
