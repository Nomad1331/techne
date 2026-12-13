import * as THREE from 'three';
import {
  solveDiffractionGrating,
  solveOpticalFibreNA,
  solvePlanckPhotocell,
  type OpticalMediumId,
} from '@techne/engine';
import type { OpticsLaserConfig, OpticsMicroscopeConfig, OpticsPlanckConfig } from '../data/experiments.js';

export type Optics2PickAction =
  | { kind: 'optics2-medium-cycle' }
  | { kind: 'optics2-laser-cycle' }
  | { kind: 'optics2-planck-filter-cycle' };

function wavelengthToColor(nm: number): number {
  if (nm < 440) return 0x8b5cf6;
  if (nm < 500) return 0x3b82f6;
  if (nm < 560) return 0x22c55e;
  if (nm < 610) return 0xf59e0b;
  if (nm < 700) return 0xef4444;
  return 0x7f1d1d;
}

function tagPick(obj: THREE.Object3D, action: Optics2PickAction, label: string) {
  obj.traverse((child) => {
    child.userData.optics2Action = action;
    child.userData.hoverLabel = label;
  });
}

function drawCanvasCard(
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
  ctx.font = '700 26px "IBM Plex Mono", monospace';
  ctx.fillText(big, 12, 70, w - 24);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 17px "IBM Plex Mono", monospace';
  ctx.fillText(sub, 12, 108, w - 24);
}

/**
 * Modular Applied Physics Brick 13 optical apparatus:
 * - optics_microscope (AP-01 Wedge Film & AP-10 Newton's Rings)
 * - optics_laser (AP-03 Diffraction Grating & AP-04 Optical Fibre NA)
 * - optics_planck (AP-09 Planck's Constant Vacuum Photocell)
 */
export class OpticsLabBench3D {
  readonly group = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];

  private readonly microGroup = new THREE.Group();
  private readonly laserGroup = new THREE.Group();
  private readonly planckGroup = new THREE.Group();

  // Microscope bench objects
  private readonly microCarriage = new THREE.Group();
  private readonly microDrum: THREE.Mesh;
  private readonly mediumTintMat: THREE.MeshPhysicalMaterial;
  private readonly wedgeGlassTop: THREE.Mesh;
  private readonly newtonLensTop: THREE.Mesh;
  private readonly pipetteBtn: THREE.Group;
  private readonly sodiumLampMat: THREE.MeshStandardMaterial;

  // Laser bench objects
  private readonly laserApertureMat: THREE.MeshStandardMaterial;
  private readonly mainRayMat: THREE.MeshBasicMaterial;
  private readonly orderRayGroup = new THREE.Group();
  private readonly gratingHolderGroup = new THREE.Group();
  private readonly fibreCordGroup = new THREE.Group();
  private readonly fibreCordMat: THREE.MeshStandardMaterial;
  private readonly fibreConeMesh: THREE.Mesh;
  private readonly fibreConeMat: THREE.MeshBasicMaterial;
  private readonly screenGroup = new THREE.Group();
  private readonly screenCanvas: HTMLCanvasElement;
  private readonly screenTex: THREE.CanvasTexture;

  // Planck bench objects
  private readonly planckRayMat: THREE.MeshBasicMaterial;
  private readonly planckFilterDiscMat: THREE.MeshStandardMaterial;
  private readonly planckStopKnob: THREE.Object3D;
  private readonly planckNullLedMat: THREE.MeshStandardMaterial;
  private readonly planckCanvas: HTMLCanvasElement;
  private readonly planckTex: THREE.CanvasTexture;

  private lastKey = '';

  constructor() {
    this.group.name = 'OpticsLabBench3D';
    this.microGroup.visible = false;
    this.laserGroup.visible = false;
    this.planckGroup.visible = false;
    this.group.add(this.microGroup);
    this.group.add(this.laserGroup);
    this.group.add(this.planckGroup);

    // ═══════════════════════════════════════════════════════════════════════
    // 1. AP-01 / AP-10 TRAVELING MICROSCOPE, SODIUM LAMP & 45° SPLITTER STAGE
    // ═══════════════════════════════════════════════════════════════════════
    const lampBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 2.1, 1.55),
      new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.48, metalness: 0.25 }),
    );
    lampBox.position.set(-3.2, 1.08, -0.2);
    lampBox.castShadow = true;
    this.microGroup.add(lampBox);

    this.sodiumLampMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
    });
    const lampGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 20), this.sodiumLampMat);
    lampGlow.rotation.z = Math.PI / 2;
    lampGlow.position.set(-2.28, 1.15, -0.2);
    this.microGroup.add(lampGlow);

    const sodiumCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.56, 2.3, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    sodiumCone.rotation.z = Math.PI / 2;
    sodiumCone.position.set(-1.1, 1.15, -0.2);
    this.microGroup.add(sodiumCone);

    // Microscope Cast Iron Bed + Glass Enclosure
    const microBed = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.34, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.5, metalness: 0.38 }),
    );
    microBed.position.set(1.1, 0.2, 0.05);
    microBed.castShadow = true;
    microBed.receiveShadow = true;
    this.microGroup.add(microBed);

    const leadScrew = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 4.1, 12),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.78, roughness: 0.26 }),
    );
    leadScrew.rotation.z = Math.PI / 2;
    leadScrew.position.set(1.1, 0.44, 0.78);
    this.microGroup.add(leadScrew);

    this.microDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.38, 18),
      new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: 0.72, roughness: 0.28 }),
    );
    this.microDrum.rotation.z = Math.PI / 2;
    this.microDrum.position.set(3.3, 0.44, 0.78);
    this.microGroup.add(this.microDrum);

    // Optical flat baseplate + 45 deg splitter box under microscope objective
    const flatBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.08, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 }),
    );
    flatBase.position.set(0.85, 0.41, -0.15);
    this.microGroup.add(flatBase);

    this.mediumTintMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
      transmission: 0.55,
    });

    this.wedgeGlassTop = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.06, 0.78), this.mediumTintMat);
    this.wedgeGlassTop.position.set(0.85, 0.49, -0.15);
    this.wedgeGlassTop.rotation.z = 0.04;
    this.microGroup.add(this.wedgeGlassTop);

    this.newtonLensTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 24, 16, 0, Math.PI * 2, Math.PI * 0.7, Math.PI * 0.3),
      this.mediumTintMat,
    );
    this.newtonLensTop.position.set(0.85, 0.99, -0.15);
    this.microGroup.add(this.newtonLensTop);

    const splitterGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.03, 0.95),
      new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.36,
        roughness: 0.08,
      }),
    );
    splitterGlass.position.set(0.85, 1.15, -0.2);
    splitterGlass.rotation.z = Math.PI / 4;
    this.microGroup.add(splitterGlass);

    // Sliding Brass Traveling Microscope Column & Eyepiece
    this.microCarriage.position.set(0.85, 0.38, -0.15);
    this.microGroup.add(this.microCarriage);

    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 1.85, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.35 }),
    );
    pillar.position.set(0, 0.95, -0.45);
    this.microCarriage.add(pillar);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.18, 0.65),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.7, roughness: 0.28 }),
    );
    arm.position.set(0, 1.62, -0.2);
    this.microCarriage.add(arm);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.13, 1.15, 20),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.75, roughness: 0.26 }),
    );
    barrel.position.set(0, 1.75, 0);
    this.microCarriage.add(barrel);

    const eyepiece = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.17, 0.22, 20),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }),
    );
    eyepiece.position.set(0, 2.38, 0);
    this.microCarriage.add(eyepiece);

    // Clickable Liquid Pipette Bottle (cycle Air -> Water -> Oil)
    this.pipetteBtn = new THREE.Group();
    this.pipetteBtn.position.set(2.55, 0.42, 0.25);
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.2, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25 }),
    );
    bottle.position.y = 0.25;
    this.pipetteBtn.add(bottle);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a }),
    );
    cap.position.y = 0.62;
    this.pipetteBtn.add(cap);
    tagPick(this.pipetteBtn, { kind: 'optics2-medium-cycle' }, 'Liquid Pipette: Click to cycle Air / Water / Oil');
    this.interactiveObjects.push(this.pipetteBtn);
    this.microGroup.add(this.pipetteBtn);

    // ═══════════════════════════════════════════════════════════════════════
    // 2. AP-03 DIFFRACTION GRATING & AP-04 OPTICAL FIBRE NA BENCH
    // ═══════════════════════════════════════════════════════════════════════
    const track = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.26, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x1e2531, metalness: 0.55, roughness: 0.35 }),
    );
    track.position.set(0.2, 0.14, 0);
    track.receiveShadow = true;
    this.laserGroup.add(track);

    const laserHead = new THREE.Group();
    laserHead.position.set(-3.4, 0.95, 0);
    const laserBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.28, 1.5, 20),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.45 }),
    );
    laserBody.rotation.z = Math.PI / 2;
    laserHead.add(laserBody);
    const laserStand = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.72, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x334155 }),
    );
    laserStand.position.y = -0.36;
    laserHead.add(laserStand);
    this.laserApertureMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.8 });
    const lTip = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16), this.laserApertureMat);
    lTip.rotation.z = Math.PI / 2;
    lTip.position.x = 0.77;
    laserHead.add(lTip);
    tagPick(laserHead, { kind: 'optics2-laser-cycle' }, 'Laser Source: Click to switch wavelength (633 / 532 / 405 nm)');
    this.interactiveObjects.push(laserHead);
    this.laserGroup.add(laserHead);

    this.mainRayMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const mainRay = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.0, 8), this.mainRayMat);
    mainRay.rotation.z = Math.PI / 2;
    mainRay.position.set(-1.7, 0.95, 0);
    this.laserGroup.add(mainRay);

    // AP-03 Grating mount + order beams
    this.gratingHolderGroup.position.set(-0.7, 0.72, 0);
    const gFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.95, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.4 }),
    );
    gFrame.position.y = 0.25;
    this.gratingHolderGroup.add(gFrame);
    const gSlide = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.56, 0.56),
      new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.55 }),
    );
    gSlide.position.y = 0.25;
    this.gratingHolderGroup.add(gSlide);
    this.laserGroup.add(this.gratingHolderGroup);
    this.laserGroup.add(this.orderRayGroup);

    // AP-04 Curved Glowing Optical Fibre Patch Cord + Cone
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.6, 0.95, 0),
      new THREE.Vector3(-1.6, 0.92, 0.55),
      new THREE.Vector3(-0.6, 0.88, -0.35),
      new THREE.Vector3(0.45, 0.95, 0),
    ]);
    this.fibreCordMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xef4444,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    });
    const cordMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.045, 10, false), this.fibreCordMat);
    this.fibreCordGroup.add(cordMesh);
    const chuck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.42, 16),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8 }),
    );
    chuck.rotation.z = Math.PI / 2;
    chuck.position.set(0.45, 0.95, 0);
    this.fibreCordGroup.add(chuck);
    this.laserGroup.add(this.fibreCordGroup);

    this.fibreConeMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.fibreConeMesh = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.2, 24, 1, true), this.fibreConeMat);
    this.fibreConeMesh.rotation.z = Math.PI / 2;
    this.laserGroup.add(this.fibreConeMesh);

    // Movable Projection Screen (shared AP-03 & AP-04)
    this.screenGroup.position.set(3.2, 0.95, 0);
    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.55, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
    );
    this.screenGroup.add(screenFrame);
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 480;
    this.screenCanvas.height = 300;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const screenFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 1.4),
      new THREE.MeshBasicMaterial({ map: this.screenTex }),
    );
    screenFace.rotation.y = -Math.PI / 2;
    screenFace.position.x = -0.1;
    this.screenGroup.add(screenFace);
    this.laserGroup.add(this.screenGroup);

    // ═══════════════════════════════════════════════════════════════════════
    // 3. AP-09 PLANCK'S CONSTANT VACUUM PHOTOCELL & STOPPING METER BENCH
    // ═══════════════════════════════════════════════════════════════════════
    const pSource = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.5, 1.3),
      new THREE.MeshStandardMaterial({ color: 0x1e2531, roughness: 0.45 }),
    );
    pSource.position.set(-3.4, 0.8, -0.15);
    pSource.castShadow = true;
    this.planckGroup.add(pSource);

    this.planckFilterDiscMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.9,
      roughness: 0.18,
    });
    const filterWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 24), this.planckFilterDiscMat);
    filterWheel.rotation.z = Math.PI / 2;
    filterWheel.position.set(-2.35, 1.0, -0.15);
    tagPick(filterWheel, { kind: 'optics2-planck-filter-cycle' }, 'Filter Wheel: Click to swap wavelength filter');
    this.interactiveObjects.push(filterWheel);
    this.planckGroup.add(filterWheel);

    this.planckRayMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.45 });
    const pRay = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.85, 16), this.planckRayMat);
    pRay.rotation.z = Math.PI / 2;
    pRay.position.set(-1.35, 1.0, -0.15);
    this.planckGroup.add(pRay);

    // Vacuum Photocell Glass Dome
    const domeBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.85, 0.45, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }),
    );
    domeBase.position.set(0.0, 0.25, -0.15);
    this.planckGroup.add(domeBase);

    const glassDome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 1.25, 24),
      new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.34, roughness: 0.08 }),
    );
    glassDome.position.set(0.0, 1.05, -0.15);
    this.planckGroup.add(glassDome);

    const cathodePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.72, 16, 1, true, -Math.PI * 0.45, Math.PI * 0.9),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, side: THREE.DoubleSide }),
    );
    cathodePlate.position.set(0.0, 1.0, -0.15);
    this.planckGroup.add(cathodePlate);

    // Stopping-Potential Control Console + Null Microammeter
    const pMeter = new THREE.Mesh(
      new THREE.BoxGeometry(2.75, 1.65, 1.65),
      new THREE.MeshStandardMaterial({ color: 0x1e2531, roughness: 0.44, metalness: 0.22 }),
    );
    pMeter.position.set(3.25, 0.85, -0.15);
    pMeter.castShadow = true;
    this.planckGroup.add(pMeter);

    this.planckCanvas = document.createElement('canvas');
    this.planckCanvas.width = 340;
    this.planckCanvas.height = 140;
    this.planckTex = new THREE.CanvasTexture(this.planckCanvas);
    this.planckTex.colorSpace = THREE.SRGBColorSpace;
    const pScr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.76),
      new THREE.MeshBasicMaterial({ map: this.planckTex }),
    );
    pScr.position.set(2.95, 1.12, 0.685);
    this.planckGroup.add(pScr);

    const kKnob = new THREE.Group();
    const kb = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 18), new THREE.MeshStandardMaterial({ color: 0x475569 }));
    kb.rotation.x = Math.PI / 2;
    kb.position.z = 0.07;
    kKnob.add(kb);
    const km = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.03), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    km.position.set(0, 0.07, 0.15);
    kKnob.add(km);
    kKnob.position.set(4.18, 1.06, 0.685);
    this.planckStopKnob = kKnob;
    this.planckGroup.add(kKnob);

    this.planckNullLedMat = new THREE.MeshStandardMaterial({ color: 0x22e56b, emissive: 0x22e56b, emissiveIntensity: 0.08 });
    const nullLed = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), this.planckNullLedMat);
    nullLed.position.set(4.18, 0.56, 0.7);
    this.planckGroup.add(nullLed);
  }

  setBenchMode(benchType: string) {
    this.microGroup.visible = benchType === 'optics_microscope';
    this.laserGroup.visible = benchType === 'optics_laser';
    this.planckGroup.visible = benchType === 'optics_planck';
    this.group.visible = this.microGroup.visible || this.laserGroup.visible || this.planckGroup.visible;
  }

  syncMicroscope(cfg: OpticsMicroscopeConfig) {
    if (!this.microGroup.visible) return;
    this.wedgeGlassTop.visible = cfg.mode === 'wedge';
    this.newtonLensTop.visible = cfg.mode === 'newton';
    const normX = Math.max(-0.9, Math.min(0.9, ((cfg.carriageMm - 20) / 20) * 0.9));
    this.microCarriage.position.x = 0.85 + normX;
    this.microDrum.rotation.x = cfg.carriageMm * Math.PI * 2;

    const c = wavelengthToColor(cfg.wavelengthNm);
    this.sodiumLampMat.color.setHex(c);
    this.sodiumLampMat.emissive.setHex(c);

    const medColors: Record<OpticalMediumId, number> = {
      air: 0xe2e8f0,
      water: 0x38bdf8,
      oil: 0xfbbf24,
    };
    this.mediumTintMat.color.setHex(medColors[cfg.medium]);
  }

  syncLaser(cfg: OpticsLaserConfig) {
    if (!this.laserGroup.visible) return;
    const hex = wavelengthToColor(cfg.wavelengthNm);
    this.laserApertureMat.color.setHex(hex);
    this.laserApertureMat.emissive.setHex(hex);
    this.mainRayMat.color.setHex(hex);
    this.fibreCordMat.color.setHex(hex);
    this.fibreCordMat.emissive.setHex(hex);
    this.fibreConeMat.color.setHex(hex);

    const isDiff = cfg.mode === 'diffraction';
    this.gratingHolderGroup.visible = isDiff;
    this.orderRayGroup.visible = isDiff;
    this.fibreCordGroup.visible = !isDiff;
    this.fibreConeMesh.visible = !isDiff;

    if (isDiff) {
      const distNorm = Math.max(0, Math.min(1, (cfg.screenDistanceCm - 20) / 40));
      const scrX = 1.6 + distNorm * 2.2;
      this.screenGroup.position.x = scrX;

      const diff = solveDiffractionGrating({
        wavelengthNm: cfg.wavelengthNm,
        linesPerMm: cfg.linesPerMm,
        screenDistanceCm: cfg.screenDistanceCm,
      });

      const key = `diff|${cfg.wavelengthNm}|${cfg.linesPerMm}|${cfg.screenDistanceCm}`;
      if (key !== this.lastKey) {
        this.lastKey = key;
        while (this.orderRayGroup.children.length > 0) {
          const child = this.orderRayGroup.children[0] as THREE.Mesh;
          this.orderRayGroup.remove(child);
          child.geometry?.dispose();
          if (child.material && !Array.isArray(child.material)) {
            child.material.dispose();
          }
        }
        const ctx = this.screenCanvas.getContext('2d')!;
        ctx.fillStyle = '#0c1118';
        ctx.fillRect(0, 0, 480, 300);
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.beginPath();
        ctx.moveTo(0, 150);
        ctx.lineTo(480, 150);
        ctx.stroke();

        const startPt = new THREE.Vector3(-0.7, 0.95, 0);
        for (const o of diff.orders) {
          const zHit = Math.max(-1.0, Math.min(1.0, o.screenYCm * 0.025));
          const endPt = new THREE.Vector3(scrX - 0.1, 0.95, zHit);
          const dir = new THREE.Vector3().subVectors(endPt, startPt);
          const ray = new THREE.Mesh(
            new THREE.CylinderGeometry(0.018, 0.018, dir.length(), 8),
            new THREE.MeshBasicMaterial({ color: hex }),
          );
          ray.position.copy(startPt).addScaledVector(dir, 0.5);
          ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
          this.orderRayGroup.add(ray);

          const px = 240 - zHit * 200;
          ctx.fillStyle = `#${hex.toString(16).padStart(6, '0')}`;
          ctx.beginPath();
          ctx.arc(px, 150, o.orderM === 0 ? 11 : 8, 0, Math.PI * 2);
          ctx.fill();
        }
        this.screenTex.needsUpdate = true;
      }
    } else {
      const fNorm = Math.max(0, Math.min(1, (cfg.fibreScreenMm - 10) / 50));
      const scrX = 1.4 + fNorm * 2.4;
      this.screenGroup.position.x = scrX;
      const fibre = solveOpticalFibreNA({
        n1Core: cfg.n1Core,
        n2Cladding: cfg.n2Cladding,
        screenDistanceMm: cfg.fibreScreenMm,
      });
      const coneLen = scrX - 0.55;
      const coneRad = Math.min(0.95, (fibre.spotDiameterMm / 2) * 0.018);
      this.fibreConeMesh.scale.set(coneRad / 0.8, coneLen / 2.2, coneRad / 0.8);
      this.fibreConeMesh.position.set(0.55 + coneLen * 0.5, 0.95, 0);

      const key = `fibre|${cfg.n1Core}|${cfg.n2Cladding}|${cfg.fibreScreenMm}`;
      if (key !== this.lastKey) {
        this.lastKey = key;
        const ctx = this.screenCanvas.getContext('2d')!;
        ctx.fillStyle = '#090e14';
        ctx.fillRect(0, 0, 480, 300);
        for (const rPx of [30, 60, 90, 120]) {
          ctx.strokeStyle = 'rgba(148,163,184,0.28)';
          ctx.beginPath();
          ctx.arc(240, 150, rPx, 0, Math.PI * 2);
          ctx.stroke();
        }
        const spotPx = Math.min(125, fibre.spotDiameterMm * 2.1);
        const beamHexStr = `#${hex.toString(16).padStart(6, '0')}`;
        const rC = (hex >> 16) & 255;
        const gC = (hex >> 8) & 255;
        const bC = hex & 255;
        ctx.fillStyle = `rgba(${rC}, ${gC}, ${bC}, 0.35)`;
        ctx.beginPath();
        ctx.arc(240, 150, spotPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = beamHexStr;
        ctx.lineWidth = 2;
        ctx.stroke();
        this.screenTex.needsUpdate = true;
      }
    }
  }

  syncPlanck(cfg: OpticsPlanckConfig) {
    if (!this.planckGroup.visible) return;
    const hex = wavelengthToColor(cfg.wavelengthNm);
    this.planckFilterDiscMat.color.setHex(hex);
    this.planckFilterDiscMat.emissive.setHex(hex);
    this.planckRayMat.color.setHex(hex);

    const p = solvePlanckPhotocell({
      wavelengthNm: cfg.wavelengthNm,
      retardingVoltsV: cfg.retardingVoltsV,
      intensityMwCm2: cfg.intensityMwCm2,
    });
    const norm = Math.max(0, Math.min(1, cfg.retardingVoltsV / 2.0));
    this.planckStopKnob.rotation.z = -((-135 + norm * 270) * Math.PI) / 180;
    this.planckNullLedMat.emissiveIntensity = p.isNullPoint ? 2.4 : 0.08;

    const key = `plk|${cfg.wavelengthNm}|${cfg.retardingVoltsV.toFixed(2)}|${cfg.intensityMwCm2}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      drawCanvasCard(
        this.planckCanvas,
        p.isNullPoint ? 'PHOTOCELL · NULL POINT!' : `PHOTOCELL (${cfg.wavelengthNm} nm)`,
        `${p.photocurrentUa.toFixed(2)} uA`,
        `V_stop = ${cfg.retardingVoltsV.toFixed(2)} V`,
        p.isNullPoint ? '#22e56b' : '#38bdf8',
      );
      this.planckTex.needsUpdate = true;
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
    this.screenTex.dispose();
    this.planckTex.dispose();
  }
}
