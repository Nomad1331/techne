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
  | { kind: 'optics2-planck-power-toggle' }
  | { kind: 'optics2-planck-display-toggle' }
  | { kind: 'optics2-planck-multiplier-cycle' }
  | { kind: 'optics2-planck-intensity-cycle' }
  | { kind: 'optics2-planck-voltage-drag' }
  | { kind: 'optics2-planck-polarity-toggle' }
  | { kind: 'optics2-planck-filter-toggle' }
  | { kind: 'optics2-planck-filter-set'; wavelengthNm: number };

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

  // Planck measuring instrument objects (LEAI-50 / PC-101 silhouette)
  private readonly planckBeamMesh: THREE.Mesh;
  private readonly planckRayMat: THREE.MeshBasicMaterial;
  private readonly planckLampCarriage = new THREE.Group();
  private readonly planckCoilCable: THREE.Mesh;
  private lastPlanckLampX = Number.NaN;
  private readonly planckLampGlowMat: THREE.MeshStandardMaterial;
  private readonly planckMountedFilter = new THREE.Group();
  private readonly planckFilterDiscMat: THREE.MeshStandardMaterial;
  private readonly planckDisplaySwitch = new THREE.Group();
  private readonly planckMultKnob = new THREE.Group();
  private readonly planckIntensityKnob = new THREE.Group();
  private readonly planckStopKnob = new THREE.Group();
  private readonly planckPolaritySwitch = new THREE.Group();
  private readonly planckPowerMat: THREE.MeshStandardMaterial;
  private readonly planckNullLedMat: THREE.MeshStandardMaterial;
  private readonly planckCanvas: HTMLCanvasElement;
  private readonly planckTex: THREE.CanvasTexture;
  private readonly planckFaceTex: THREE.CanvasTexture;
  private readonly planckTrackTex: THREE.CanvasTexture;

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
    // 3. AP-09 PLANCK'S CONSTANT MEASURING INSTRUMENT (LEAI-50 / PC-101 RIG)
    // ═══════════════════════════════════════════════════════════════════════
    const creamSteel = new THREE.MeshStandardMaterial({ color: 0xd9d6c6, roughness: 0.38, metalness: 0.14 });
    const creamTopMat = new THREE.MeshStandardMaterial({ color: 0xcfcfbf, roughness: 0.44, metalness: 0.12 });
    const chromeMetal = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.24 });
    const brassBarrelMat = new THREE.MeshStandardMaterial({ color: 0xb47b2b, metalness: 0.78, roughness: 0.26 });
    const rubberFootMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 });

    // Sloped trapezoidal steel console body (Extrude along X width = 6.4)
    const slopeShape = new THREE.Shape();
    slopeShape.moveTo(-1.05, 0.08);
    slopeShape.lineTo(1.05, 0.08);
    slopeShape.lineTo(0.76, 1.02);
    slopeShape.lineTo(-1.05, 1.02);
    slopeShape.closePath();
    const chassisGeo = new THREE.ExtrudeGeometry(slopeShape, { depth: 6.4, bevelEnabled: false });
    // rotateY(-PI/2) places Shape +X slope edge cleanly on front (+Z) facing camera
    chassisGeo.rotateY(-Math.PI / 2);
    chassisGeo.translate(3.2, 0, 0);
    const chassisMesh = new THREE.Mesh(chassisGeo, creamSteel);
    chassisMesh.castShadow = true;
    chassisMesh.receiveShadow = true;
    this.planckGroup.add(chassisMesh);

    for (const fx of [-2.85, 2.85]) {
      for (const fz of [-0.85, 0.85]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.09, 14), rubberFootMat);
        foot.position.set(fx, 0.045, fz);
        this.planckGroup.add(foot);
      }
    }

    // Silkscreened Sloped Front Faceplate (matches angle atan2(0.29, 0.94) ~ 17.15 deg from vertical)
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = 1024;
    faceCanvas.height = 220;
    const fCtx = faceCanvas.getContext('2d')!;
    fCtx.fillStyle = '#dcd9c8';
    fCtx.fillRect(0, 0, 1024, 220);
    fCtx.strokeStyle = '#1e293b';
    fCtx.lineWidth = 2;
    fCtx.strokeRect(10, 10, 1004, 200);
    fCtx.fillStyle = '#111827';
    fCtx.font = '700 18px "IBM Plex Sans", sans-serif';
    fCtx.fillText("PLANCK'S CONSTANT MEASURING INSTRUMENT", 408, 32);
    fCtx.font = '600 11px "IBM Plex Mono", monospace';
    fCtx.fillText('DISPLAY MODE', 94, 202);
    fCtx.textAlign = 'right';
    fCtx.fillText('CURRENT(uA)', 114, 174);
    fCtx.textAlign = 'left';
    fCtx.fillText('VOLTAGE(V)', 154, 174);
    fCtx.fillText('CURRENT', 265, 184);
    fCtx.fillText('MULTIPLIER', 256, 198);
    fCtx.fillText('x0.001', 238, 106);
    fCtx.fillText('x0.01', 268, 72);
    fCtx.fillText('x0.1', 302, 72);
    fCtx.fillText('x1', 324, 106);
    fCtx.fillText('LIGHT', 376, 184);
    fCtx.fillText('INTENSITY', 362, 198);
    fCtx.fillText('OFF', 350, 142);
    fCtx.fillText('VOLTAGE ADJUSTOR', 632, 194);
    fCtx.fillText('VOLTAGE DIRECTION', 762, 194);
    fCtx.fillText('(-)', 768, 134);
    fCtx.fillText('(+)', 832, 134);
    fCtx.fillText('INDICATOR', 882, 114);
    fCtx.fillText('POWER', 896, 194);

    // Silkscreened internal circuit schematic cleanly bounded inside [428..636] (clear of Voltage Adjustor at px=684)
    fCtx.strokeStyle = '#1f2937';
    fCtx.lineWidth = 2;
    fCtx.strokeRect(428, 48, 208, 128);
    fCtx.strokeRect(748, 48, 114, 128);
    // Schematic symbols (photocell + opamp triangle + meter circles + wiper)
    fCtx.beginPath();
    fCtx.arc(462, 98, 14, 0, Math.PI * 2);
    fCtx.moveTo(476, 98);
    fCtx.lineTo(510, 98);
    fCtx.moveTo(510, 78);
    fCtx.lineTo(510, 118);
    fCtx.lineTo(542, 98);
    fCtx.closePath();
    fCtx.moveTo(542, 98);
    fCtx.lineTo(576, 98);
    fCtx.lineTo(576, 148);
    fCtx.lineTo(462, 148);
    fCtx.lineTo(462, 112);
    fCtx.moveTo(616, 72);
    fCtx.lineTo(616, 150);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.arc(526, 148, 10, 0, Math.PI * 2);
    fCtx.arc(598, 122, 10, 0, Math.PI * 2);
    fCtx.stroke();
    fCtx.font = '700 10px "IBM Plex Mono", monospace';
    fCtx.fillText('K', 518, 102);
    fCtx.fillText('uA', 520, 151);
    fCtx.fillText('V', 595, 126);

    this.planckFaceTex = new THREE.CanvasTexture(faceCanvas);
    this.planckFaceTex.colorSpace = THREE.SRGBColorSpace;
    const faceTilt = Math.atan2(0.29, 0.94); // exact front slope normal tilt
    const faceHolder = new THREE.Group();
    // Offset slightly proud (+0.005 along normal) so faceplate never z-fights against extruded chassis slope
    faceHolder.position.set(0, 0.552, 0.91);
    faceHolder.rotation.x = -faceTilt;

    const faceplatePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6.32, 0.96),
      new THREE.MeshBasicMaterial({ map: this.planckFaceTex }),
    );
    faceHolder.add(faceplatePlane);

    // Inset Black Bezel Red 7-Segment LED Display (left side of sloped faceplate)
    const ledBezel = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.44, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x0f1117, roughness: 0.35 }),
    );
    ledBezel.position.set(-2.34, 0.06, 0.02);
    faceHolder.add(ledBezel);

    this.planckCanvas = document.createElement('canvas');
    this.planckCanvas.width = 220;
    this.planckCanvas.height = 88;
    this.planckTex = new THREE.CanvasTexture(this.planckCanvas);
    this.planckTex.colorSpace = THREE.SRGBColorSpace;
    const ledFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.34),
      new THREE.MeshBasicMaterial({ map: this.planckTex }),
    );
    ledFace.position.set(-2.34, 0.06, 0.055);
    faceHolder.add(ledFace);

    // Helper for silver rotary knobs & toggle switches mounted orthogonally on sloped faceplate
    const makePanelKnob = (radius: number, action: Optics2PickAction, label: string) => {
      const grp = new THREE.Group();
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, 0.14, 22), chromeMetal);
      cap.rotation.x = Math.PI / 2;
      cap.position.z = 0.07;
      const notch = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, radius * 0.85, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x0f172a }),
      );
      notch.position.set(0, radius * 0.42, 0.145);
      grp.add(cap, notch);
      tagPick(grp, action, label);
      this.interactiveObjects.push(grp);
      return grp;
    };

    const makeBatSwitch = (action: Optics2PickAction, label: string) => {
      const grp = new THREE.Group();
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), chromeMetal);
      nut.rotation.x = Math.PI / 2;
      nut.position.z = 0.02;
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.16, 10), chromeMetal);
      lever.rotation.x = Math.PI / 2;
      lever.position.z = 0.09;
      grp.add(nut, lever);
      tagPick(grp, action, label);
      this.interactiveObjects.push(grp);
      return grp;
    };

    this.planckDisplaySwitch.add(makeBatSwitch({ kind: 'optics2-planck-display-toggle' }, 'Display Switch: Toggle CURRENT (uA) <-> VOLTAGE (V)'));
    this.planckDisplaySwitch.position.set(-2.34, -0.26, 0.02);
    faceHolder.add(this.planckDisplaySwitch);

    this.planckMultKnob.add(makePanelKnob(0.125, { kind: 'optics2-planck-multiplier-cycle' }, 'Current Multiplier: Step x1 -> x0.1 -> x0.01 -> x0.001'));
    this.planckMultKnob.position.set(-1.34, -0.05, 0.02);
    faceHolder.add(this.planckMultKnob);

    this.planckIntensityKnob.add(makePanelKnob(0.11, { kind: 'optics2-planck-intensity-cycle' }, 'Light Intensity Knob: Click to cycle intensity'));
    this.planckIntensityKnob.position.set(-0.74, -0.05, 0.02);
    faceHolder.add(this.planckIntensityKnob);

    this.planckStopKnob.add(makePanelKnob(0.135, { kind: 'optics2-planck-voltage-drag' }, 'Voltage Adjustor: Drag vertically to turn bias voltage'));
    this.planckStopKnob.position.set(1.06, -0.04, 0.02);
    faceHolder.add(this.planckStopKnob);

    this.planckPolaritySwitch.add(makeBatSwitch({ kind: 'optics2-planck-polarity-toggle' }, 'Voltage Direction: Toggle (-) Retarding / (+) Forward'));
    this.planckPolaritySwitch.position.set(1.88, -0.04, 0.02);
    faceHolder.add(this.planckPolaritySwitch);

    this.planckNullLedMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfacc15,
      emissiveIntensity: 1.0,
    });
    const pilotLed = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), this.planckNullLedMat);
    pilotLed.position.set(2.58, 0.14, 0.03);
    faceHolder.add(pilotLed);

    this.planckPowerMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xdc2626,
      emissiveIntensity: 1.2,
    });
    const pwrRocker = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.07), this.planckPowerMat);
    pwrRocker.position.set(2.58, -0.18, 0.03);
    tagPick(pwrRocker, { kind: 'optics2-planck-power-toggle' }, 'Mains Power Switch: ON / OFF');
    this.interactiveObjects.push(pwrRocker);
    faceHolder.add(pwrRocker);

    this.planckGroup.add(faceHolder);

    // Top Deck Millimeter Track Rail (x in [-1.45..+2.95], Z in [-0.60..+0.32] fully supporting pedestal & ruler)
    const trackCanvas = document.createElement('canvas');
    trackCanvas.width = 512;
    trackCanvas.height = 48;
    const tCtx = trackCanvas.getContext('2d')!;
    tCtx.fillStyle = '#e5e7eb';
    tCtx.fillRect(0, 0, 512, 48);
    tCtx.strokeStyle = '#334155';
    tCtx.fillStyle = '#0f172a';
    tCtx.font = '700 14px "IBM Plex Mono", monospace';
    // Track width 4.35 spans X in [-1.425, +2.925]; map cm = 15..45 cleanly so carriage 20..40 cm tracks ticks!
    for (let cm = 15; cm <= 45; cm++) {
      const px = ((cm - 15) / 30) * 512;
      tCtx.beginPath();
      tCtx.moveTo(px, 0);
      tCtx.lineTo(px, cm % 5 === 0 ? 22 : 12);
      tCtx.stroke();
      if (cm % 5 === 0 && cm > 15 && cm < 45) tCtx.fillText(`${cm}`, px - 8, 39);
    }
    this.planckTrackTex = new THREE.CanvasTexture(trackCanvas);
    this.planckTrackTex.colorSpace = THREE.SRGBColorSpace;
    const railBase = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.08, 0.92), creamTopMat);
    railBase.position.set(0.75, 1.06, -0.15);
    const rulerPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4.35, 0.18),
      new THREE.MeshBasicMaterial({ map: this.planckTrackTex }),
    );
    rulerPlane.rotation.x = -Math.PI / 2;
    rulerPlane.position.set(0.75, 1.104, 0.21);
    const cordDeckSocket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a }),
    );
    cordDeckSocket.position.set(2.92, 1.05, -0.15);
    this.planckGroup.add(railBase, rulerPlane, cordDeckSocket);

    // Left Photocell Box Housing + Brass Cylindrical Collimator Drawtube
    const photoHousing = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.18, 1.05), creamSteel);
    photoHousing.position.set(-2.22, 1.61, -0.15);
    photoHousing.castShadow = true;
    const brassDrawtube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.56, 24, 1, true),
      brassBarrelMat,
    );
    brassDrawtube.material.side = THREE.DoubleSide;
    brassDrawtube.rotation.z = Math.PI / 2;
    brassDrawtube.position.set(-1.46, 1.84, -0.15);
    const cavityDark = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 20),
      new THREE.MeshBasicMaterial({ color: 0x05080d }),
    );
    cavityDark.rotation.y = Math.PI / 2;
    cavityDark.position.set(-1.62, 1.84, -0.15);
    this.planckGroup.add(photoHousing, brassDrawtube, cavityDark);

    // Swappable Color Filter Lens Cap snapped onto Drawtube Mouth (-1.18)
    this.planckFilterDiscMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.85,
      roughness: 0.12,
    });
    const capRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.31, 0.14, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, side: THREE.DoubleSide }),
    );
    capRim.rotation.z = Math.PI / 2;
    const capGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 24), this.planckFilterDiscMat);
    capGlass.rotation.z = Math.PI / 2;
    capGlass.position.x = 0.04;
    this.planckMountedFilter.add(capRim, capGlass);
    this.planckMountedFilter.position.set(-1.16, 1.84, -0.15);
    tagPick(this.planckMountedFilter, { kind: 'optics2-planck-filter-toggle' }, 'Mounted Filter Cap: Click to remove cap from brass drawtube');
    this.interactiveObjects.push(this.planckMountedFilter);
    this.planckGroup.add(this.planckMountedFilter);

    // Side Bench Spare Filter Tray Rack (6 color caps waiting cleanly on tray)
    const trayDeck = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 0.56), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    trayDeck.position.set(-1.4, 0.05, 1.68);
    this.planckGroup.add(trayDeck);
    for (const [idx, wl] of [405, 470, 525, 590, 635, 850].entries()) {
      const hex = wavelengthToColor(wl);
      const stand = new THREE.Group();
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.06, 16),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6 }),
      );
      rim.rotation.x = Math.PI / 2;
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.07, 16),
        new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.55 }),
      );
      glass.rotation.x = Math.PI / 2;
      stand.add(rim, glass);
      stand.position.set(-2.4 + idx * 0.4, 0.22, 1.68);
      tagPick(stand, { kind: 'optics2-planck-filter-set', wavelengthNm: wl }, `Install ${wl} nm Filter Cap onto Drawtube`);
      this.interactiveObjects.push(stand);
      this.planckGroup.add(stand);
    }

    // Sliding Lamp Housing + Pedestal + Rear Dome + Helical Coiled Cable (anchored strictly behind lamp dome!)
    const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.28, 20), creamSteel);
    pedBase.position.y = 0.14;
    const pedArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.22), creamSteel);
    pedArm.position.y = 0.45;
    const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.54, 0.56), creamSteel);
    lampHead.position.y = 0.74;
    const rearDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      chromeMetal,
    );
    rearDome.rotation.z = -Math.PI / 2;
    rearDome.position.set(0.32, 0.74, 0);
    this.planckLampGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfde68a,
      emissiveIntensity: 1.4,
    });
    const frontLens = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 18), this.planckLampGlowMat);
    frontLens.rotation.z = Math.PI / 2;
    frontLens.position.set(-0.33, 0.74, 0);
    this.planckLampCarriage.add(pedBase, pedArm, lampHead, rearDome, frontLens);
    this.planckLampCarriage.position.set(0.75, 1.1, -0.15);
    this.planckGroup.add(this.planckLampCarriage);

    // Helical coiled black power cord from back of lamp housing to deck port (built dynamically per lampX)
    this.planckCoilCable = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 }),
    );
    this.planckGroup.add(this.planckCoilCable);

    // Dynamic Collimated Optical Beam between Sliding Lamp and Photocell Mouth
    this.planckRayMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.36 });
    this.planckBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.0, 16), this.planckRayMat);
    this.planckBeamMesh.rotation.z = Math.PI / 2;
    this.planckBeamMesh.position.set(0.0, 1.84, -0.15);
    this.planckGroup.add(this.planckBeamMesh);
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
    const filterHex = wavelengthToColor(cfg.wavelengthNm);
    this.planckMountedFilter.visible = cfg.filterInstalled;
    this.planckFilterDiscMat.color.setHex(filterHex);
    this.planckFilterDiscMat.emissive.setHex(filterHex);

    const lampOn = cfg.powerOn && cfg.lampIntensityPct > 0;
    this.planckPowerMat.emissiveIntensity = cfg.powerOn ? 1.5 : 0.05;
    this.planckNullLedMat.emissiveIntensity = cfg.powerOn ? 1.4 : 0.05;
    this.planckLampGlowMat.emissiveIntensity = lampOn ? 0.4 + (cfg.lampIntensityPct / 100) * 1.4 : 0.03;

    // Position sliding lamp carriage strictly aligned to ruler scale (20..40 cm -> x in [-0.70..+2.20])
    const distClamped = Math.max(20, Math.min(40, cfg.distanceCm));
    const lampX = -1.425 + ((distClamped - 15) / 30) * 4.35;
    this.planckLampCarriage.position.x = lampX;

    if (Math.abs(lampX - this.lastPlanckLampX) > 1e-4) {
      this.lastPlanckLampX = lampX;
      const startX = lampX + 0.56; // strictly behind lamp rear dome
      const endX = 2.92; // fixed cord socket on top-right deck
      const coilPts: THREE.Vector3[] = [];
      const coilTurns = 11;
      for (let i = 0; i <= 72; i++) {
        const t = i / 72;
        const theta = t * coilTurns * Math.PI * 2;
        const sx = startX + t * (endX - startX);
        const sy = 1.8 - t * 0.74 - Math.sin(t * Math.PI) * 0.22 + Math.cos(theta) * 0.04;
        const sz = -0.15 + Math.sin(theta) * 0.04;
        coilPts.push(new THREE.Vector3(sx, sy, sz));
      }
      this.planckCoilCable.geometry.dispose();
      this.planckCoilCable.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 72, 0.026, 8, false);
    }

    const mouthX = cfg.filterInstalled ? -1.16 : -1.44;
    const beamStart = lampX - 0.34;
    const beamLen = Math.max(0.2, beamStart - mouthX);
    this.planckBeamMesh.visible = lampOn;
    this.planckBeamMesh.scale.y = beamLen;
    this.planckBeamMesh.position.x = mouthX + beamLen * 0.5;
    this.planckRayMat.color.setHex(cfg.filterInstalled ? filterHex : 0xfef3c7);
    this.planckRayMat.opacity = 0.14 + (cfg.lampIntensityPct / 100) * 0.36;

    // Physical switch toggles & rotary knob angles on sloped faceplate
    this.planckDisplaySwitch.rotation.y = cfg.displayMode === 'CURRENT' ? -0.45 : 0.45;
    this.planckPolaritySwitch.rotation.y = cfg.voltageDirection === 'reverse' ? -0.45 : 0.45;

    const multSteps = [0.001, 0.01, 0.1, 1];
    const multIdx = Math.max(0, multSteps.indexOf(cfg.currentMultiplier));
    this.planckMultKnob.rotation.z = -((-58 + multIdx * 38) * Math.PI) / 180;
    this.planckIntensityKnob.rotation.z = -((-135 + (cfg.lampIntensityPct / 100) * 270) * Math.PI) / 180;
    const vNorm = Math.max(0, Math.min(1, cfg.retardingVoltsV / 2.5));
    this.planckStopKnob.rotation.z = -((-135 + vNorm * 270) * Math.PI) / 180;

    const p = solvePlanckPhotocell({
      wavelengthNm: cfg.wavelengthNm,
      retardingVoltsV: cfg.retardingVoltsV,
      intensityMwCm2: cfg.intensityMwCm2,
      powerOn: cfg.powerOn,
      voltageDirection: cfg.voltageDirection,
      lampIntensityPct: cfg.lampIntensityPct,
      distanceCm: cfg.distanceCm,
      filterInstalled: cfg.filterInstalled,
      currentMultiplier: cfg.currentMultiplier,
    });

    const key = [
      cfg.powerOn,
      cfg.displayMode,
      cfg.currentMultiplier,
      cfg.lampIntensityPct,
      cfg.voltageDirection,
      cfg.distanceCm,
      cfg.filterInstalled,
      cfg.wavelengthNm,
      cfg.retardingVoltsV.toFixed(2),
    ].join('|');

    if (key !== this.lastKey) {
      this.lastKey = key;
      const ctx = this.planckCanvas.getContext('2d')!;
      ctx.fillStyle = '#120606';
      ctx.fillRect(0, 0, 220, 88);
      if (cfg.powerOn) {
        ctx.fillStyle = '#ff3b1f';
        ctx.font = '700 44px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        const txt =
          cfg.displayMode === 'VOLTAGE'
            ? `${cfg.voltageDirection === 'reverse' ? '-' : '+'}${cfg.retardingVoltsV.toFixed(2)}`
            : p.displayString;
        ctx.fillText(txt, 178, 56);
        ctx.font = '700 16px "IBM Plex Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fca5a5';
        ctx.fillText(cfg.displayMode === 'VOLTAGE' ? 'V' : 'uA', 184, 56);
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = p.isNullPoint ? '#22e56b' : '#94a3b8';
        ctx.fillText(
          cfg.displayMode === 'VOLTAGE'
            ? `BIAS ${cfg.voltageDirection === 'reverse' ? 'RETARD (-)' : 'ACCEL (+)'}`
            : p.displayOverflow
              ? `OVF (>1.999 x${cfg.currentMultiplier})`
              : `RANGE x${cfg.currentMultiplier}`,
          12,
          79,
        );
      }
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
    this.planckFaceTex.dispose();
    this.planckTrackTex.dispose();
    this.planckCoilCable.geometry.dispose();
  }
}
