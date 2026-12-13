import * as THREE from 'three';
import {
  solveHallEffect,
  solvePt100,
  solveUltrasonic,
  type HallSampleId,
} from '@techne/engine';
import type {
  HallEffectConfig,
  Pt100Config,
  UltrasonicConfig,
} from '../data/experiments.js';

export type SensorPickAction =
  | { kind: 'pt100-stirrer-toggle' }
  | { kind: 'pt100-wire-toggle' }
  | { kind: 'hall-polarity-flip' }
  | { kind: 'hall-sample-cycle' }
  | { kind: 'ultra-tilt-toggle' };

function tagPick(obj: THREE.Object3D, action: SensorPickAction, label: string) {
  obj.traverse((child) => {
    child.userData.sensorAction = action;
    child.userData.hoverLabel = label;
  });
}

function drawSensorCard(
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
  ctx.fillText(title, 12, 28, w - 24);
  ctx.fillStyle = accent;
  ctx.font = '700 25px "IBM Plex Mono", monospace';
  ctx.fillText(big, 12, 69, w - 24);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 16px "IBM Plex Mono", monospace';
  ctx.fillText(sub, 12, 108, w - 24);
}

/**
 * Modular Applied Physics Brick 14 Sensors & Solid-State Apparatus:
 * - sensor_pt100 (AP-02 Heated Oil Bath, Pt100 Probe & Wheatstone Null Console)
 * - sensor_hall (AP-05 U-Core Electromagnet, Sliding Ge Crystal Probe & Gaussmeter)
 * - sensor_ultrasonic (AP-06 Millimeter Acoustic Track, TX/RX Horns & Reflector Trolley)
 */
export class SensorLabBench3D {
  readonly group = new THREE.Group();

  private readonly pt100Group = new THREE.Group();
  private readonly hallGroup = new THREE.Group();
  private readonly ultraGroup = new THREE.Group();
  private readonly interactiveObjects: THREE.Object3D[] = [];

  // Pt100 refs
  private readonly heaterPlateMat: THREE.MeshStandardMaterial;
  private readonly stirrerBar: THREE.Mesh;
  private readonly mercuryCol: THREE.Mesh;
  private readonly wireSwitchMesh: THREE.Mesh;
  private readonly wireSwitchMat: THREE.MeshStandardMaterial;
  private readonly ptCanvas: HTMLCanvasElement;
  private readonly ptTex: THREE.CanvasTexture;
  private stirrerActive = true;

  // Hall refs
  private readonly northLedMat: THREE.MeshStandardMaterial;
  private readonly southLedMat: THREE.MeshStandardMaterial;
  private readonly crystalChip: THREE.Mesh;
  private readonly crystalMat: THREE.MeshStandardMaterial;
  private readonly hallProbeArm = new THREE.Group();
  private readonly hallCanvas: HTMLCanvasElement;
  private readonly hallTex: THREE.CanvasTexture;

  // Ultrasonic refs
  private readonly ultraTrolley = new THREE.Group();
  private readonly reflectorPlate: THREE.Mesh;
  private readonly waveArcs: THREE.Mesh[] = [];
  private readonly waveArcMat: THREE.MeshBasicMaterial;
  private readonly ultraCanvas: HTMLCanvasElement;
  private readonly ultraTex: THREE.CanvasTexture;

  private lastKey = '';

  constructor() {
    this.group.visible = false;
    const metalDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.78 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.35 });

    // ── 1. AP-02 Pt100 Oil Bath + Wheatstone Bridge ───────────────────────
    this.pt100Group.visible = false;
    const bathChassis = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 1.8), metalDark);
    bathChassis.position.set(-1.3, 0.225, 0);
    this.pt100Group.add(bathChassis);

    this.heaterPlateMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xea580c,
      emissiveIntensity: 0.08,
      roughness: 0.4,
    });
    const hotPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.08, 28), this.heaterPlateMat);
    hotPlate.position.set(-1.3, 0.49, 0);
    this.pt100Group.add(hotPlate);

    // Oil Bath Glass Vessel & Amber Thermal Oil
    const oilBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.56, 0.95, 28),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.35,
        roughness: 0.2,
      }),
    );
    oilBody.position.set(-1.3, 1.0, 0);
    this.pt100Group.add(oilBody);

    const glassRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.6, 1.15, 28, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.22, side: THREE.DoubleSide }),
    );
    glassRim.position.set(-1.3, 1.1, 0);
    this.pt100Group.add(glassRim);

    // Magnetic Stirrer Pill
    this.stirrerBar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.05, 0.24, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }),
    );
    this.stirrerBar.rotation.z = Math.PI / 2;
    this.stirrerBar.position.set(-1.3, 0.59, 0);
    this.pt100Group.add(this.stirrerBar);

    const stirBtn = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.22), brassMat);
    stirBtn.position.set(-1.85, 0.46, 0.7);
    tagPick(stirBtn, { kind: 'pt100-stirrer-toggle' }, 'Click to Toggle Magnetic Stirrer');
    this.pt100Group.add(stirBtn);
    this.interactiveObjects.push(stirBtn);

    // Stainless Pt100 Sheath & Glass Thermometer
    const ptProbe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 12), brassMat);
    ptProbe.position.set(-1.12, 1.18, 0.12);
    this.pt100Group.add(ptProbe);

    const thermTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.35, 12),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.45 }),
    );
    thermTube.position.set(-1.48, 1.22, -0.1);
    this.pt100Group.add(thermTube);

    this.mercuryCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 1.0, 10),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    this.mercuryCol.position.set(-1.48, 0.85, -0.1);
    this.pt100Group.add(this.mercuryCol);

    // Wheatstone Bridge & Millivolt Console
    const ptConsole = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 1.3), metalDark);
    ptConsole.position.set(1.45, 0.575, 0);
    this.pt100Group.add(ptConsole);

    this.ptCanvas = document.createElement('canvas');
    this.ptCanvas.width = 340;
    this.ptCanvas.height = 140;
    this.ptTex = new THREE.CanvasTexture(this.ptCanvas);
    const ptOled = new THREE.Mesh(
      new THREE.PlaneGeometry(1.72, 0.68),
      new THREE.MeshBasicMaterial({ map: this.ptTex }),
    );
    ptOled.position.set(1.45, 0.72, 0.66);
    this.pt100Group.add(ptOled);

    this.wireSwitchMat = new THREE.MeshStandardMaterial({ color: 0x22e56b, roughness: 0.35 });
    this.wireSwitchMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.12), this.wireSwitchMat);
    this.wireSwitchMesh.position.set(1.45, 0.25, 0.68);
    tagPick(this.wireSwitchMesh, { kind: 'pt100-wire-toggle' }, 'Click to Toggle 3-Wire vs 2-Wire Lead Fault');
    this.pt100Group.add(this.wireSwitchMesh);
    this.interactiveObjects.push(this.wireSwitchMesh);

    this.group.add(this.pt100Group);

    // ── 2. AP-05 Hall Effect Electromagnet + Gaussmeter Probe ──────────────
    this.hallGroup.visible = false;
    const yokeBase = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.32, 1.4), baseMat);
    yokeBase.position.set(-1.25, 0.16, 0);
    this.hallGroup.add(yokeBase);

    // Left and Right Vertical Electromagnet Pole Pieces + Copper Coils
    const coilMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.35, metalness: 0.75 });
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.35, 0.65), metalDark);
      pillar.position.set(-1.25 + side * 0.85, 0.98, 0);
      this.hallGroup.add(pillar);

      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.75, 22), coilMat);
      coil.rotation.z = Math.PI / 2;
      coil.position.set(-1.25 + side * 0.45, 1.25, 0);
      this.hallGroup.add(coil);
    }

    this.northLedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });
    this.southLedMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.5 });
    const leftPoleLed = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 14), this.northLedMat);
    leftPoleLed.position.set(-1.95, 1.65, 0.35);
    const rightPoleLed = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 14), this.southLedMat);
    rightPoleLed.position.set(-0.55, 1.65, 0.35);
    this.hallGroup.add(leftPoleLed, rightPoleLed);

    // Sliding Hall Crystal & Gaussmeter Probe Holder entering gap from front-Z
    const probeRail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 1.9), metalDark);
    probeRail.position.set(-1.25, 0.6, 0.9);
    this.hallGroup.add(probeRail);

    const wandShaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 1.15), brassMat);
    wandShaft.position.set(0, 1.25, 0.55);
    this.crystalMat = new THREE.MeshStandardMaterial({ color: 0x22e56b, roughness: 0.25, emissive: 0x16a34a, emissiveIntensity: 0.4 });
    this.crystalChip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.28), this.crystalMat);
    this.crystalChip.position.set(0, 1.25, 0);
    tagPick(this.crystalChip, { kind: 'hall-sample-cycle' }, 'Click to Swap Ge p-type / Ge n-type / InAs Wafer');
    this.hallProbeArm.add(wandShaft, this.crystalChip);
    this.hallProbeArm.position.set(-1.25, 0, 0);
    this.hallGroup.add(this.hallProbeArm);
    this.interactiveObjects.push(this.crystalChip);

    // Dual Gaussmeter + Hall Console with Clickable Polarity Switch
    const hallConsole = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.25, 1.3), metalDark);
    hallConsole.position.set(1.55, 0.625, 0);
    this.hallGroup.add(hallConsole);

    this.hallCanvas = document.createElement('canvas');
    this.hallCanvas.width = 340;
    this.hallCanvas.height = 140;
    this.hallTex = new THREE.CanvasTexture(this.hallCanvas);
    const hallOled = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.72),
      new THREE.MeshBasicMaterial({ map: this.hallTex }),
    );
    hallOled.position.set(1.55, 0.78, 0.66);
    this.hallGroup.add(hallOled);

    const polSwitch = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.14), brassMat);
    polSwitch.position.set(1.55, 0.25, 0.68);
    tagPick(polSwitch, { kind: 'hall-polarity-flip' }, 'Click to Reverse Electromagnet Polarity');
    this.hallGroup.add(polSwitch);
    this.interactiveObjects.push(polSwitch);

    this.group.add(this.hallGroup);

    // ── 3. AP-06 Ultrasonic Millimeter Track & Trolley Reflector ───────────
    this.ultraGroup.visible = false;
    const trackBeam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 0.72), baseMat);
    trackBeam.position.set(0, 0.12, 0);
    this.ultraGroup.add(trackBeam);

    // Stamped Millimeter / Centimeter Scale Strip along top of track
    const scaleCanvas = document.createElement('canvas');
    scaleCanvas.width = 512;
    scaleCanvas.height = 64;
    const sCtx = scaleCanvas.getContext('2d')!;
    sCtx.fillStyle = '#0f172a';
    sCtx.fillRect(0, 0, 512, 64);
    sCtx.strokeStyle = '#94a3b8';
    sCtx.fillStyle = '#cbd5e1';
    sCtx.font = '600 16px "IBM Plex Mono", monospace';
    for (let cm = 0; cm <= 200; cm += 10) {
      const px = 20 + (cm / 200) * 472;
      sCtx.beginPath();
      sCtx.moveTo(px, 0);
      sCtx.lineTo(px, 28);
      sCtx.stroke();
      if (cm % 40 === 0) sCtx.fillText(`${cm}cm`, px - 12, 52);
    }
    const scaleStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(5.3, 0.34),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(scaleCanvas) }),
    );
    scaleStrip.rotation.x = -Math.PI / 2;
    scaleStrip.position.set(0, 0.245, 0.16);
    this.ultraGroup.add(scaleStrip);

    // TX/RX Piezo Transducer Housing at Left End (x = -2.45)
    const txBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, 0.65), metalDark);
    txBox.position.set(-2.45, 0.66, -0.05);
    this.ultraGroup.add(txBox);
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
    for (const zOff of [-0.22, 0.12]) {
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 20), hornMat);
      horn.rotation.z = Math.PI / 2;
      horn.position.set(-2.14, 0.78, zOff);
      this.ultraGroup.add(horn);
    }

    // Animated Acoustic Wavefront Arcs along path
    this.waveArcMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.14 + i * 0.08, 0.18 + i * 0.08, 24), this.waveArcMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-1.6 + i * 0.7, 0.78, -0.05);
      this.waveArcs.push(ring);
      this.ultraGroup.add(ring);
    }

    // Draggable Reflector Trolley & Tiltable Acoustic Target Plate
    const carriageBase = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.62), brassMat);
    carriageBase.position.set(0, 0.36, -0.05);
    this.reflectorPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.9, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.4 }),
    );
    this.reflectorPlate.position.set(0, 0.85, -0.05);
    tagPick(this.reflectorPlate, { kind: 'ultra-tilt-toggle' }, 'Click Reflector to Toggle Alignment (0 deg / 35 deg Fault)');
    this.ultraTrolley.add(carriageBase, this.reflectorPlate);
    this.ultraGroup.add(this.ultraTrolley);
    this.interactiveObjects.push(this.reflectorPlate);

    // 40 kHz Echo Controller OLED Readout positioned clearly to the right behind ruler track
    const ultraConsole = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.9, 0.9), metalDark);
    ultraConsole.position.set(1.85, 0.45, -1.1);
    this.ultraGroup.add(ultraConsole);

    this.ultraCanvas = document.createElement('canvas');
    this.ultraCanvas.width = 340;
    this.ultraCanvas.height = 140;
    this.ultraTex = new THREE.CanvasTexture(this.ultraCanvas);
    const ultraOled = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 0.62),
      new THREE.MeshBasicMaterial({ map: this.ultraTex }),
    );
    ultraOled.position.set(1.85, 0.56, -0.64);
    this.ultraGroup.add(ultraOled);

    this.group.add(this.ultraGroup);
  }

  setBenchMode(benchType: string) {
    this.pt100Group.visible = benchType === 'sensor_pt100';
    this.hallGroup.visible = benchType === 'sensor_hall';
    this.ultraGroup.visible = benchType === 'sensor_ultrasonic';
    this.group.visible =
      this.pt100Group.visible || this.hallGroup.visible || this.ultraGroup.visible;
  }

  syncPt100(cfg: Pt100Config) {
    if (!this.pt100Group.visible) return;
    this.stirrerActive = cfg.stirrerOn;
    const heatNorm = Math.max(0, Math.min(1, (cfg.bathTempC - 20) / 140));
    this.heaterPlateMat.emissiveIntensity = 0.08 + heatNorm * 1.45;
    this.mercuryCol.scale.y = 0.25 + heatNorm * 0.85;
    this.mercuryCol.position.y = 0.55 + this.mercuryCol.scale.y * 0.42;
    this.wireSwitchMat.color.setHex(cfg.twoWireFault ? 0xef4444 : 0x22e56b);
    this.wireSwitchMesh.rotation.z = cfg.twoWireFault ? -0.35 : 0.35;

    const sol = solvePt100({
      bathTempC: cfg.bathTempC,
      twoWireLeadOhms: cfg.twoWireFault ? 1.5 : 0,
      bridgeBalanceOhms: cfg.bridgeBalanceOhms,
    });
    const key = `pt|${cfg.bathTempC.toFixed(1)}|${cfg.bridgeBalanceOhms.toFixed(2)}|${cfg.twoWireFault}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      drawSensorCard(
        this.ptCanvas,
        sol.isBridgeBalanced ? 'WHEATSTONE · NULL BALANCED!' : `Pt100 (${cfg.twoWireFault ? '2-Wire Fault' : '3-Wire Comp'})`,
        `R = ${sol.measuredResistanceOhms.toFixed(2)} Ω`,
        `T=${cfg.bathTempC.toFixed(1)}°C | ΔV=${sol.bridgeVoltageMv.toFixed(1)}mV`,
        sol.isBridgeBalanced ? '#22e56b' : cfg.twoWireFault ? '#f87171' : '#38bdf8',
      );
      this.ptTex.needsUpdate = true;
    }
  }

  syncHall(cfg: HallEffectConfig) {
    if (!this.hallGroup.visible) return;
    const sol = solveHallEffect({
      sampleId: cfg.sampleId as HallSampleId,
      coilCurrentA: cfg.coilCurrentA,
      sampleCurrentMa: cfg.sampleCurrentMa,
      probeOffsetMm: cfg.probeOffsetMm,
    });

    const isNegField = cfg.coilCurrentA < 0;
    this.northLedMat.color.setHex(isNegField ? 0x38bdf8 : 0xef4444);
    this.northLedMat.emissive.setHex(isNegField ? 0x38bdf8 : 0xef4444);
    this.southLedMat.color.setHex(isNegField ? 0xef4444 : 0x38bdf8);
    this.southLedMat.emissive.setHex(isNegField ? 0xef4444 : 0x38bdf8);

    // Slide Hall crystal probe out of magnet pole gap in Z/X
    this.hallProbeArm.position.set(-1.25, 0, (cfg.probeOffsetMm / 30) * 0.95);
    const chipHex = cfg.sampleId === 'ge_p' ? 0x22e56b : cfg.sampleId === 'ge_n' ? 0x38bdf8 : 0xa855f7;
    this.crystalMat.color.setHex(chipHex);
    this.crystalMat.emissive.setHex(chipHex);

    const key = `hall|${cfg.sampleId}|${cfg.coilCurrentA.toFixed(2)}|${cfg.sampleCurrentMa.toFixed(1)}|${cfg.probeOffsetMm}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      drawSensorCard(
        this.hallCanvas,
        `${sol.sample.label} (t=${sol.sample.thicknessMm}mm)`,
        `V_H = ${sol.hallVoltageMv >= 0 ? '+' : ''}${sol.hallVoltageMv.toFixed(2)} mV`,
        `B=${sol.effectiveFieldGauss.toFixed(0)}G | Ix=${cfg.sampleCurrentMa.toFixed(1)}mA`,
        sol.hallVoltageMv >= 0 ? '#22e56b' : '#f59e0b',
      );
      this.hallTex.needsUpdate = true;
    }
  }

  syncUltrasonic(cfg: UltrasonicConfig) {
    if (!this.ultraGroup.visible) return;
    const sol = solveUltrasonic({
      reflectorCm: cfg.reflectorCm,
      ambientTempC: cfg.ambientTempC,
      carrierKhz: cfg.carrierKhz,
      reflectorAngleDeg: cfg.reflectorAngleDeg,
    });

    const normDist = Math.max(0, Math.min(1, (cfg.reflectorCm - 5) / 195));
    const trolleyX = -1.75 + normDist * 4.25;
    this.ultraTrolley.position.x = trolleyX;
    this.reflectorPlate.rotation.y = (cfg.reflectorAngleDeg * Math.PI) / 180;

    // Place wavefront arcs between TX (-2.05) and trolleyX
    const span = Math.max(0.2, trolleyX - -2.05);
    this.waveArcs.forEach((arc, i) => {
      arc.position.x = -2.0 + ((i + 1) / 5) * span;
      arc.visible = !sol.blindZoneWarning;
    });
    this.waveArcMat.color.setHex(sol.echoDetected ? 0x38bdf8 : 0xf97316);
    this.waveArcMat.opacity = sol.echoDetected ? 0.42 : 0.2;

    const key = `ult|${cfg.reflectorCm}|${cfg.ambientTempC}|${cfg.reflectorAngleDeg}|${cfg.carrierKhz}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      drawSensorCard(
        this.ultraCanvas,
        sol.echoDetected ? `40 kHz ECHO LOCK (${cfg.ambientTempC}°C)` : 'ECHO LOST (CHECK TILT / RANGE)',
        `TOF = ${sol.tofUs.toFixed(0)} μs`,
        `d=${cfg.reflectorCm.toFixed(1)}cm | c=${sol.speedOfSoundMs.toFixed(1)}m/s`,
        sol.echoDetected ? '#22e56b' : '#f87171',
      );
      this.ultraTex.needsUpdate = true;
    }
  }

  update(dt: number) {
    if (this.pt100Group.visible && this.stirrerActive) {
      this.stirrerBar.rotation.y += dt * 9.5;
    }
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
    this.ptTex.dispose();
    this.hallTex.dispose();
    this.ultraTex.dispose();
  }
}
