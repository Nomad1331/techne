import * as THREE from 'three';
import {
  solveElectronMicroscope,
  type EmSpecimenId,
} from '@techne/engine';
import type { ElectronScopeConfig } from '../data/experiments.js';

export type ElectronScopePickAction =
  | { kind: 'em-mode-toggle' }
  | { kind: 'em-specimen-cycle' }
  | { kind: 'em-kv-cycle' };

function tagPick(obj: THREE.Object3D, action: ElectronScopePickAction, label: string) {
  obj.traverse((child) => {
    child.userData.emAction = action;
    child.userData.hoverLabel = label;
  });
}

function drawConsoleCard(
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
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.fillText(big, 12, 68, w - 24);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 16px "IBM Plex Mono", monospace';
  ctx.fillText(sub, 12, 108, w - 24);
}

/**
 * Modular Applied Physics Brick 15 Electron Microscopy Column Workbench:
 * - AP-08 (em_sem): Field-Emission SEM column, SE/BSE chamber & specimen stage
 * - AP-11 (em_tem): High-Tension 200 kV TEM column, side-entry rod & green phosphor screen
 */
export class ElectronScopeBench3D {
  readonly group = new THREE.Group();
  private readonly interactiveObjects: THREE.Object3D[] = [];

  private readonly hvCollarMat: THREE.MeshStandardMaterial;
  private readonly electronBeamMat: THREE.MeshBasicMaterial;
  private readonly beamUpperCone: THREE.Mesh;
  private readonly apertureBar: THREE.Mesh;
  private readonly modeRingMesh: THREE.Mesh;
  private readonly modeRingMat: THREE.MeshStandardMaterial;
  private readonly specimenMesh: THREE.Mesh;
  private readonly specimenMat: THREE.MeshStandardMaterial;
  private readonly stageGroup = new THREE.Group();

  // TEM-specific projector column + green phosphor viewing screen
  private readonly temLowerCol = new THREE.Group();
  private readonly phosphorCanvas: HTMLCanvasElement;
  private readonly phosphorTex: THREE.CanvasTexture;

  // Digital Optics Telemetry Console
  private readonly oledCanvas: HTMLCanvasElement;
  private readonly oledTex: THREE.CanvasTexture;

  private lastKey = '';

  constructor() {
    this.group.visible = false;
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.65,
      side: THREE.DoubleSide,
    });
    const steelBrushed = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.35,
      metalness: 0.78,
      side: THREE.DoubleSide,
    });
    const brassCollar = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.72 });

    // Heavy vibration-isolated granite plinth under electron column
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.28, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
    );
    plinth.position.set(-1.1, 0.14, 0);
    this.group.add(plinth);

    // Electron Gun Turret (top) + HV Glowing Ring
    const gunCap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.55, 28), steelDark);
    gunCap.position.set(-1.1, 2.75, 0);
    this.group.add(gunCap);

    this.hvCollarMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    const hvRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 12, 28), this.hvCollarMat);
    hvRing.rotation.x = Math.PI / 2;
    hvRing.position.set(-1.1, 2.48, 0);
    tagPick(hvRing, { kind: 'em-kv-cycle' }, 'Click HV Turret Ring to Step Accelerating Voltage (kV)');
    this.group.add(hvRing);
    this.interactiveObjects.push(hvRing);

    // Cutaway Electron Column Barrel (Half-Cylinder Outer Shell exposing internal beam cone)
    const columnCutaway = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 1.35, 24, 1, false, Math.PI * 0.45, Math.PI * 1.15),
      steelBrushed,
    );
    columnCutaway.position.set(-1.1, 1.82, 0);
    this.group.add(columnCutaway);

    // Copper Condenser & Objective Lens Coils
    for (const yPos of [2.15, 1.65]) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 12, 24), brassCollar);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(-1.1, yPos, 0);
      this.group.add(coil);
    }

    // Clickable Detector / Mode Selector Ring (SE/BSE vs BF/SAED)
    this.modeRingMat = new THREE.MeshStandardMaterial({
      color: 0x22e56b,
      emissive: 0x22e56b,
      emissiveIntensity: 0.4,
      roughness: 0.3,
    });
    this.modeRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.045, 12, 28), this.modeRingMat);
    this.modeRingMesh.rotation.x = Math.PI / 2;
    this.modeRingMesh.position.set(-1.1, 1.32, 0);
    tagPick(this.modeRingMesh, { kind: 'em-mode-toggle' }, 'Click to Toggle SE/BSE (SEM) or Bright-Field/SAED (TEM)');
    this.group.add(this.modeRingMesh);
    this.interactiveObjects.push(this.modeRingMesh);

    // Movable Objective Aperture Rod protruding right from column
    this.apertureBar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 12), brassCollar);
    this.apertureBar.rotation.z = Math.PI / 2;
    this.apertureBar.position.set(-0.65, 1.48, 0.12);
    this.group.add(this.apertureBar);

    // Converging Electron Beam Cone inside Cutaway Column
    this.electronBeamMat = new THREE.MeshBasicMaterial({
      color: 0x3fe4ff,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
    });
    this.beamUpperCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.15, 22, 1, true), this.electronBeamMat);
    this.beamUpperCone.rotation.x = Math.PI;
    this.beamUpperCone.position.set(-1.1, 1.9, 0);
    this.group.add(this.beamUpperCone);

    // Vacuum Chamber Base + Motorized Specimen Stage
    const chamberWall = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.82, 0.85, 28, 1, false, Math.PI * 0.4, Math.PI * 1.2),
      steelDark,
    );
    chamberWall.position.set(-1.1, 0.72, 0);
    this.group.add(chamberWall);

    const stagePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.08, 22), steelBrushed);
    this.specimenMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 });
    this.specimenMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.09, 18), this.specimenMat);
    this.specimenMesh.position.y = 0.08;
    tagPick(this.specimenMesh, { kind: 'em-specimen-cycle' }, 'Click Specimen Stub to Swap Au / Al-Cu / Si Sample');
    this.stageGroup.add(stagePlate, this.specimenMesh);
    this.stageGroup.position.set(-1.1, 0.75, 0);
    this.group.add(this.stageGroup);
    this.interactiveObjects.push(this.specimenMesh);

    // TEM Lower Projector Chamber + Green CRT Phosphor Viewing Hood positioned cleanly in front (0% occluded)
    const projTube = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.5, 24), steelDark);
    projTube.position.set(-1.1, 0.55, 0);
    const screenHood = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 28), steelDark);
    screenHood.rotation.x = Math.PI / 2 - Math.PI / 5;
    screenHood.position.set(-1.1, 0.62, 0.72);
    this.phosphorCanvas = document.createElement('canvas');
    this.phosphorCanvas.width = 256;
    this.phosphorCanvas.height = 256;
    this.phosphorTex = new THREE.CanvasTexture(this.phosphorCanvas);
    this.phosphorTex.colorSpace = THREE.SRGBColorSpace;
    const phosphorDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.39, 32),
      new THREE.MeshBasicMaterial({ map: this.phosphorTex }),
    );
    phosphorDisc.rotation.x = -Math.PI / 5;
    phosphorDisc.position.set(-1.1, 0.68, 0.8);
    this.temLowerCol.add(projTube, screenHood, phosphorDisc);
    this.temLowerCol.visible = false;
    this.group.add(this.temLowerCol);

    // Digital Column Telemetry Console beside Vacuum Column (x = +1.7)
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.35, 1.25), steelDark);
    consoleBox.position.set(1.65, 0.675, 0);
    this.group.add(consoleBox);

    this.oledCanvas = document.createElement('canvas');
    this.oledCanvas.width = 340;
    this.oledCanvas.height = 140;
    this.oledTex = new THREE.CanvasTexture(this.oledCanvas);
    this.oledTex.colorSpace = THREE.SRGBColorSpace;
    const consoleScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.78, 0.72),
      new THREE.MeshBasicMaterial({ map: this.oledTex }),
    );
    consoleScreen.position.set(1.65, 0.82, 0.635);
    this.group.add(consoleScreen);
  }

  setBenchMode(benchType: string) {
    const isSem = benchType === 'em_sem';
    const isTem = benchType === 'em_tem';
    this.group.visible = isSem || isTem;
    this.temLowerCol.visible = isTem;
    this.stageGroup.visible = isSem;
  }

  sync(cfg: ElectronScopeConfig) {
    if (!this.group.visible) return;
    const sol = solveElectronMicroscope({
      scope: cfg.scope,
      specimenId: cfg.specimenId as EmSpecimenId,
      beamKv: cfg.beamKv,
      workingDistanceMm: cfg.workingDistanceMm,
      condenserPct: cfg.condenserPct,
      objectiveFocusPct: cfg.objectiveFocusPct,
      stigmatorX: cfg.stigmatorX,
      stigmatorY: cfg.stigmatorY,
      apertureUm: cfg.apertureUm,
      magnification: cfg.magnification,
      stageXUm: cfg.stageXUm,
      stageYUm: cfg.stageYUm,
      detectorMode: cfg.detectorMode,
      temMode: cfg.temMode,
      cameraLengthMm: cfg.cameraLengthMm,
    });

    const isTem = cfg.scope === 'TEM';
    this.hvCollarMat.emissiveIntensity = 0.55 + Math.min(1.5, cfg.beamKv / 120);
    this.apertureBar.position.x = -0.65 + (cfg.apertureUm / 150) * 0.22;
    this.modeRingMat.color.setHex(
      isTem
        ? cfg.temMode === 'SAED'
          ? 0xa855f7
          : 0x22e56b
        : cfg.detectorMode === 'BSE'
          ? 0xf59e0b
          : 0x38bdf8,
    );
    this.modeRingMat.emissive.copy(this.modeRingMat.color);

    const specColors: Record<EmSpecimenId, number> = {
      au_nanoparticles: 0xfacc15,
      al_cu_grain: 0xd97706,
      si_microchip: 0x94a3b8,
    };
    this.specimenMat.color.setHex(specColors[cfg.specimenId]);

    // Move SEM stage height cleanly with workingDistanceMm & X/Y stage pan
    if (!isTem) {
      const wdNorm = Math.max(0, Math.min(1, (cfg.workingDistanceMm - 5) / 20));
      this.stageGroup.position.set(
        -1.1 + (cfg.stageXUm / 50) * 0.14,
        0.92 - wdNorm * 0.34,
        (cfg.stageYUm / 50) * 0.14,
      );
    }

    const key = [
      cfg.scope,
      cfg.specimenId,
      cfg.beamKv,
      cfg.workingDistanceMm,
      cfg.condenserPct,
      cfg.apertureUm,
      cfg.objectiveFocusPct,
      cfg.stigmatorX,
      cfg.stigmatorY,
      cfg.detectorMode,
      cfg.temMode,
      cfg.cameraLengthMm,
      cfg.magnification,
    ].join('|');

    if (key !== this.lastKey) {
      this.lastKey = key;
      const inFocus = Math.abs(sol.defocusDeltaPct) <= 2.5 && sol.astigmatismError <= 2.0;
      drawConsoleCard(
        this.oledCanvas,
        isTem ? `TEM · ${cfg.temMode} (L=${cfg.cameraLengthMm}mm)` : `SEM · ${cfg.detectorMode} DETECTOR`,
        `${cfg.beamKv} kV · λ=${sol.wavelengthPm.toFixed(2)}pm`,
        inFocus ? `SHARP FOCUS (res=${sol.effResolutionNm.toFixed(1)}nm)` : `Res=${sol.effResolutionNm.toFixed(1)}nm (Tune Focus!)`,
        inFocus ? '#22e56b' : '#f59e0b',
      );
      this.oledTex.needsUpdate = true;

      if (isTem) {
        const ctx = this.phosphorCanvas.getContext('2d')!;
        ctx.fillStyle = '#041a0d';
        ctx.fillRect(0, 0, 256, 256);
        if (cfg.temMode === 'SAED') {
          // Fixed physical detector scale (24 mm radius -> 98 px) so Camera Length L and beam kV visibly resize rings!
          const scale = 98 / 24;
          ctx.fillStyle = '#86efac';
          ctx.beginPath();
          ctx.arc(128, 128, 5, 0, Math.PI * 2);
          ctx.fill();
          for (const r of sol.saedRings) {
            ctx.strokeStyle = `rgba(134, 239, 172, ${0.35 + r.relIntensity * 0.6})`;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(128, 128, r.radiusMm * scale, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = 'rgba(34, 229, 107, 0.25)';
          ctx.beginPath();
          ctx.arc(128, 128, 108, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#052e16';
          for (let i = 0; i < 8; i++) {
            const px = 76 + ((i * 53) % 104);
            const py = 74 + ((i * 37) % 108);
            ctx.beginPath();
            ctx.arc(px, py, 7 + (i % 3) * 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        this.phosphorTex.needsUpdate = true;
      }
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
    this.phosphorTex.dispose();
    this.oledTex.dispose();
  }
}
