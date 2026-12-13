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
  private readonly sodiumWoodTex: THREE.CanvasTexture;
  private readonly microHScaleTex: THREE.CanvasTexture;
  private readonly microVScaleTex: THREE.CanvasTexture;
  private readonly microPlateTex: THREE.CanvasTexture;
  private readonly microVernierSliderTex: THREE.CanvasTexture;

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
    // 1. AP-01 / AP-10 TRAVELING MICROSCOPE (0.02mm VERNIER) & WOODEN SODIUM LAMP
    // ═══════════════════════════════════════════════════════════════════════
    const makeWoodTex = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#a46432';
      ctx.fillRect(0, 0, 256, 512);
      for (let x = 0; x < 256; x += 4) {
        const wave = Math.sin(x * 0.22) * 18 + Math.cos(x * 0.07) * 14;
        ctx.fillStyle = x % 8 === 0 ? `rgba(58,28,8,${0.12 + Math.abs(wave) / 140})` : `rgba(218,158,92,${0.08 + Math.abs(wave) / 220})`;
        ctx.fillRect(x, 0, 3, 512);
      }
      ctx.strokeStyle = 'rgba(40,18,4,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, 248, 504);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const makeHorizMainScaleTex = () => {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 96;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#dce2ea';
      ctx.fillRect(0, 0, 1024, 96);
      ctx.strokeStyle = '#0f172a';
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      for (let mm = 0; mm <= 180; mm++) {
        const px = 28 + (mm / 180) * 968;
        const isCm = mm % 10 === 0;
        const is5 = mm % 5 === 0;
        ctx.lineWidth = isCm ? 2.2 : 1.1;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, isCm ? 40 : is5 ? 28 : 18);
        ctx.stroke();
        if (isCm) ctx.fillText(String(mm / 10), px, 68);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const makeVernierSliderTex = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 96;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#e5e9ef';
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = '#111827';
      ctx.fillStyle = '#111827';
      ctx.font = '700 18px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('0     mm    10', 128, 30);
      for (let i = 0; i <= 50; i++) {
        const px = 24 + (i / 50) * 208;
        const maj = i % 5 === 0;
        ctx.lineWidth = maj ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(px, 96);
        ctx.lineTo(px, maj ? 54 : 68);
        ctx.stroke();
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const makeVertScaleTex = () => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#eab308';
      ctx.fillRect(0, 0, 160, 512);
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(92, 0, 68, 512);
      ctx.strokeStyle = '#0f172a';
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 20px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      for (let mm = 10; mm <= 135; mm += 2) {
        const y = 486 - ((mm - 10) / 125) * 452;
        const isCm = mm % 10 === 0;
        ctx.lineWidth = isCm ? 2.2 : 1.1;
        ctx.beginPath();
        ctx.moveTo(96, y);
        ctx.lineTo(isCm ? 64 : 78, y);
        ctx.stroke();
        if (isCm) ctx.fillText(String(mm / 10), 58, y + 7);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const makeBadgePlateTex = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#d1d5db';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, 236, 236);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 28px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('VERNIER', 128, 76);
      ctx.fillText('READING', 128, 122);
      ctx.font = '700 32px "IBM Plex Mono", monospace';
      ctx.fillText('0.02 mm', 128, 178);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    this.sodiumWoodTex = makeWoodTex();
    this.microHScaleTex = makeHorizMainScaleTex();
    this.microVernierSliderTex = makeVernierSliderTex();
    this.microVScaleTex = makeVertScaleTex();
    this.microPlateTex = makeBadgePlateTex();

    // Slotted Hinged Wooden Sodium Vapor Lamp Housing (matching lab box photo)
    const woodMat = new THREE.MeshStandardMaterial({ map: this.sodiumWoodTex, roughness: 0.62, metalness: 0.04 });
    const chromeHardware = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.24 });

    const lampHousing = new THREE.Group();
    lampHousing.position.set(-3.25, 0, -0.34);
    this.microGroup.add(lampHousing);

    const lampBox = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.48, 1.46), woodMat);
    lampBox.position.y = 1.24;
    lampBox.castShadow = true;
    lampBox.receiveShadow = true;
    lampHousing.add(lampBox);

    // Top power cord grommet, lid studs & black power cable draping off rear
    const topBolt1 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), chromeHardware);
    topBolt1.position.set(0.15, 2.495, 0.24);
    const topBolt2 = topBolt1.clone();
    topBolt2.position.set(0.15, 2.495, -0.24);
    lampHousing.add(topBolt1, topBolt2);

    const cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.48, 0),
      new THREE.Vector3(-0.62, 2.55, -0.22),
      new THREE.Vector3(-0.98, 1.45, -0.58),
      new THREE.Vector3(-1.15, 0.08, -0.65),
    ]);
    const mainsCordMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cordCurve, 22, 0.035, 8, false),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
    );
    lampHousing.add(mainsCordMesh);

    // Metal butterfly door hinges on front-right edge (+X, +Z corner)
    for (const hy of [0.56, 1.92]) {
      const hingeLeafA = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.14), chromeHardware);
      hingeLeafA.position.set(0.77, hy, 0.65);
      const hingeLeafB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.04), chromeHardware);
      hingeLeafB.position.set(0.69, hy, 0.74);
      const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 10), chromeHardware);
      hingePin.position.set(0.77, hy, 0.74);
      lampHousing.add(hingeLeafA, hingeLeafB, hingePin);
    }
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.12), chromeHardware);
    latch.position.set(0.775, 1.24, -0.71);
    lampHousing.add(latch);

    // Vertical Slit Aperture on Stage-Facing Door (+X side) glowing at 589.3nm
    const slitRecess = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.48, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x3f240e, roughness: 0.85 }),
    );
    slitRecess.position.set(0.745, 1.24, 0);
    lampHousing.add(slitRecess);

    this.sodiumLampMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.65,
    });
    const slitGlow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.38, 0.1), this.sodiumLampMat);
    slitGlow.position.set(0.765, 1.24, 0);
    lampHousing.add(slitGlow);

    const sodiumCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.56, 2.35, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.15,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    sodiumCone.rotation.z = Math.PI / 2;
    sodiumCone.position.set(-1.3, 1.15, -0.34);
    this.microGroup.add(sodiumCone);

    // Authentic Black Cast-Iron Bed + Twin Rails + Stainless 0-18cm Horizontal Main Scale
    const blackCast = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.42, metalness: 0.45 });
    const brushedSilver = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.25 });
    const goldenColumnMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, roughness: 0.34, metalness: 0.32 });

    const microBed = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.32, 2.25), blackCast);
    microBed.position.set(0.95, 0.21, 0.1);
    microBed.castShadow = true;
    microBed.receiveShadow = true;
    this.microGroup.add(microBed);

    // Leveling feet thumbscrews at front corners
    for (const fx of [-1.25, 3.15]) {
      const footKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.11, 20), blackCast);
      footKnob.position.set(fx, 0.14, 1.12);
      const footStem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 12), chromeHardware);
      footStem.position.set(fx, 0.09, 1.12);
      this.microGroup.add(footKnob, footStem);
    }

    // White porcelain illumination stage inset on rear half of bed
    const stageDeck = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.04, 1.04),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 }),
    );
    stageDeck.position.set(0.95, 0.39, -0.34);
    this.microGroup.add(stageDeck);

    // Twin precision horizontal chrome guide rods + right fine lead-screw wheel
    for (const rz of [0.44, 0.76]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.15, 14), chromeHardware);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0.95, 0.45, rz);
      this.microGroup.add(rod);
    }
    const leadScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.45, 12), brushedSilver);
    leadScrew.rotation.z = Math.PI / 2;
    leadScrew.position.set(1.12, 0.45, 0.6);
    this.microGroup.add(leadScrew);

    this.microDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 22), brushedSilver);
    this.microDrum.rotation.z = Math.PI / 2;
    this.microDrum.position.set(3.48, 0.45, 0.6);
    this.microGroup.add(this.microDrum);

    // Front Etched Stainless 0..18 cm Horizontal Main Scale Strip
    const hScaleBar = new THREE.Mesh(
      new THREE.BoxGeometry(4.05, 0.06, 0.24),
      brushedSilver,
    );
    hScaleBar.position.set(0.95, 0.39, 0.96);
    const hScaleFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.96, 0.21),
      new THREE.MeshBasicMaterial({ map: this.microHScaleTex }),
    );
    hScaleFace.rotation.x = -Math.PI / 2;
    hScaleFace.position.set(0.95, 0.422, 0.96);
    this.microGroup.add(hScaleBar, hScaleFace);

    // Optical dark circular flat + Wedge/Newton Stage + 45 deg splitter centered under microscope
    const flatBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.6, 0.08, 28),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 }),
    );
    flatBase.position.set(0.85, 0.45, -0.34);
    this.microGroup.add(flatBase);

    this.mediumTintMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
      transmission: 0.55,
    });

    this.wedgeGlassTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.72), this.mediumTintMat);
    this.wedgeGlassTop.position.set(0.85, 0.52, -0.34);
    this.wedgeGlassTop.rotation.z = 0.04;
    this.microGroup.add(this.wedgeGlassTop);

    this.newtonLensTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 24, 16, 0, Math.PI * 2, Math.PI * 0.7, Math.PI * 0.3),
      this.mediumTintMat,
    );
    this.newtonLensTop.position.set(0.85, 0.98, -0.34);
    this.microGroup.add(this.newtonLensTop);

    const splitterGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.03, 0.85),
      new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.36,
        roughness: 0.08,
      }),
    );
    splitterGlass.position.set(0.85, 1.15, -0.34);
    splitterGlass.rotation.z = Math.PI / 4;
    this.microGroup.add(splitterGlass);

    // Sliding Travelling Microscope Carriage (Horizontal Vernier Slider + Loupe + Side L-Arm Golden Pillar + Tube)
    this.microCarriage.position.set(0.85, 0.38, 0.56);
    this.microGroup.add(this.microCarriage);

    const PILLAR_X = -1.28;
    const PILLAR_Z = -0.88;
    const hCarriageBlock = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.2, 0.72), blackCast);
    hCarriageBlock.position.set(-0.65, 0.12, -0.04);
    this.microCarriage.add(hCarriageBlock);

    // Solid rear saddle leg physically linking front guide carriage to the vertical column base (zero float)
    const rearCarriageLeg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 1.18), blackCast);
    rearCarriageLeg.position.set(PILLAR_X, 0.12, -0.44);
    this.microCarriage.add(rearCarriageLeg);

    // Chrome 0..10 (0.02mm LC) Horizontal Vernier Plate sliding cleanly against main 0-18 cm ruler
    const hVernierPlate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.24), brushedSilver);
    hVernierPlate.position.set(0, 0.04, 0.36);
    const hVernierFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.21),
      new THREE.MeshBasicMaterial({ map: this.microVernierSliderTex }),
    );
    hVernierFace.rotation.x = -Math.PI / 2;
    hVernierFace.position.set(0, 0.068, 0.36);
    this.microCarriage.add(hVernierPlate, hVernierFace);

    // Swinging Reading Magnifier Loupe over Horizontal Vernier
    const loupeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 10), chromeHardware);
    loupeStem.position.set(0.14, 0.22, 0.38);
    const loupeRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 10, 20), blackCast);
    loupeRing.rotation.x = Math.PI / 2;
    loupeRing.position.set(0.14, 0.4, 0.38);
    const loupeLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.02, 18),
      new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, roughness: 0.05 }),
    );
    loupeLens.position.set(0.14, 0.4, 0.38);
    this.microCarriage.add(loupeStem, loupeRing, loupeLens);

    // Golden-Yellow Vertical Column (-1.28 left of microscope axis so lens/splitter stage stays 100% unobstructed across 15..25 mm)
    const goldPillar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.28, 0.34), goldenColumnMat);
    goldPillar.position.set(PILLAR_X, 1.32, PILLAR_Z);
    goldPillar.castShadow = true;
    this.microCarriage.add(goldPillar);

    const vScaleFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 2.1),
      new THREE.MeshBasicMaterial({ map: this.microVScaleTex }),
    );
    vScaleFace.position.set(PILLAR_X, 1.32, PILLAR_Z + 0.172);
    this.microCarriage.add(vScaleFace);

    const topCapScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.45, 14), chromeHardware);
    topCapScrew.position.set(PILLAR_X, 2.66, PILLAR_Z);
    const topCapWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.09, 24), chromeHardware);
    topCapWheel.position.set(PILLAR_X, 2.9, PILLAR_Z);
    this.microCarriage.add(topCapScrew, topCapWheel);

    // Vertical Sliding Carriage Block with 'VERNIER READING 0.02 mm' Metal Nameplate on front face
    const vSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.7, 0.46), blackCast);
    vSaddle.position.set(PILLAR_X, 1.72, PILLAR_Z);
    this.microCarriage.add(vSaddle);

    const nameplate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.44),
      new THREE.MeshBasicMaterial({ map: this.microPlateTex }),
    );
    nameplate.position.set(PILLAR_X, 1.72, PILLAR_Z + 0.235);
    this.microCarriage.add(nameplate);

    // Horizontal Cross-Arm bridging right (+X) from Golden Pillar to Microscope Optical Tube directly over stage
    const crossArm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.34, 16), blackCast);
    crossArm.rotation.z = Math.PI / 2;
    crossArm.position.set(PILLAR_X * 0.5, 1.72, -0.9);
    this.microCarriage.add(crossArm);

    // Polished Chrome + Black Anodized Microscope Tube & Pinion Focus Knob
    const midTubeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 22), blackCast);
    midTubeCollar.position.set(0, 1.72, -0.9);
    const upperChromeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.56, 22), chromeHardware);
    upperChromeTube.position.set(0, 2.18, -0.9);
    const lowerChromeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.115, 0.48, 22), chromeHardware);
    lowerChromeTube.position.set(0, 1.3, -0.9);
    const objectiveNose = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.07, 0.14, 18), blackCast);
    objectiveNose.position.set(0, 1.0, -0.9);
    const eyepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.155, 0.16, 20), blackCast);
    eyepiece.position.set(0, 2.52, -0.9);
    const focusStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.32, 12), chromeHardware);
    focusStem.rotation.z = Math.PI / 2;
    focusStem.position.set(0.24, 1.72, -0.9);
    const focusKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 20), chromeHardware);
    focusKnob.rotation.z = Math.PI / 2;
    focusKnob.position.set(0.4, 1.72, -0.9);
    this.microCarriage.add(
      midTubeCollar,
      upperChromeTube,
      lowerChromeTube,
      objectiveNose,
      eyepiece,
      focusStem,
      focusKnob,
    );

    // Clickable Liquid Pipette Bottle (cycle Air -> Water -> Oil)
    this.pipetteBtn = new THREE.Group();
    this.pipetteBtn.position.set(2.55, 0.42, -0.35);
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

    // Movable Projection Screen (shared AP-03 & AP-04: 2.98 wide = ±22 cm on screen)
    this.screenGroup.position.set(3.2, 0.95, 0);
    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.62, 3.12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
    );
    this.screenGroup.add(screenFrame);
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 560;
    this.screenCanvas.height = 300;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const screenFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.992, 1.48),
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
    const normX = Math.max(-0.4, Math.min(0.4, ((cfg.carriageMm - 20) / 10) * 0.4));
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
      // Uniform 1:1 physical metric scaling (0.068 world units per cm) so diffraction angles NEVER change when screen slides!
      const SCALE_PER_CM = 0.068;
      const GRATING_X = -0.7;
      const SCREEN_HALF_CM = 22;
      const SCREEN_HALF_Z = SCREEN_HALF_CM * SCALE_PER_CM; // 1.496 inside 2.98m plane
      const scrFaceX = GRATING_X + cfg.screenDistanceCm * SCALE_PER_CM;
      this.screenGroup.position.x = scrFaceX + 0.1;

      const diff = solveDiffractionGrating({
        wavelengthNm: cfg.wavelengthNm,
        linesPerMm: cfg.linesPerMm,
        screenDistanceCm: cfg.screenDistanceCm,
        screenHalfWidthCm: SCREEN_HALF_CM,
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
        // Calibrated white/cream ruled diffraction strip so printed laser dots pop like lab strip paper
        ctx.fillStyle = '#0d131c';
        ctx.fillRect(0, 0, 560, 300);
        ctx.strokeStyle = 'rgba(148,163,184,0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 150);
        ctx.lineTo(560, 150);
        ctx.stroke();

        ctx.font = '600 13px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        for (let cm = -20; cm <= 20; cm += 5) {
          const xTick = 280 - (cm / SCREEN_HALF_CM) * 280;
          ctx.beginPath();
          ctx.moveTo(xTick, 140);
          ctx.lineTo(xTick, cm % 10 === 0 ? 168 : 160);
          ctx.stroke();
          if (cm % 10 === 0) ctx.fillText(`${cm}`, xTick, 186);
        }

        const startPt = new THREE.Vector3(GRATING_X, 0.95, 0);
        const dxScreen = scrFaceX - GRATING_X;
        const cssHex = `#${hex.toString(16).padStart(6, '0')}`;

        for (const o of diff.orders) {
          const rad = (o.angleDeg * Math.PI) / 180;
          // Constant physical direction unit vector — independent of screen distance!
          const rayDir = new THREE.Vector3(Math.cos(rad), 0, -Math.sin(rad)).normalize();
          const zAtScreen = -dxScreen * Math.tan(rad);
          const hitsScreen = Math.abs(zAtScreen) <= SCREEN_HALF_Z;

          // If it misses screen edges, let the unbent fixed-angle ray pass cleanly behind/past the screen!
          const segLen = hitsScreen ? new THREE.Vector3(dxScreen, 0, zAtScreen).length() : 4.7;
          const endPt = startPt.clone().addScaledVector(rayDir, segLen);
          const segVec = endPt.clone().sub(startPt);

          const ray = new THREE.Mesh(
            new THREE.CylinderGeometry(o.orderM === 0 ? 0.024 : 0.016, o.orderM === 0 ? 0.024 : 0.016, segVec.length(), 8),
            new THREE.MeshBasicMaterial({
              color: hex,
              transparent: !hitsScreen,
              opacity: hitsScreen ? 1.0 : 0.65,
            }),
          );
          ray.position.copy(startPt).addScaledVector(segVec, 0.5);
          ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rayDir);
          this.orderRayGroup.add(ray);

          if (hitsScreen) {
            // Mirror Z -> canvas u=0..1 accurately (-Z maps to px < 280, exact 280/half-width scale)
            const px = 280 - (o.screenYCm / SCREEN_HALF_CM) * 280;
            if (o.orderM === 0) {
              // Prominent m=0 central bright fringe
              ctx.fillStyle = `${cssHex}55`;
              ctx.beginPath();
              ctx.arc(px, 150, 22, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = cssHex;
              ctx.beginPath();
              ctx.arc(px, 150, 12, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(px, 150, 5.5, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle = `${cssHex}44`;
              ctx.beginPath();
              ctx.arc(px, 150, 11, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = cssHex;
              ctx.beginPath();
              ctx.arc(px, 150, 6.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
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
      const SCREEN_MM_HALF = 40;
      const pxPerMm = 140 / SCREEN_MM_HALF;
      // Screen height is 1.48 (half-height 0.74 around y=0.95) so keep cone radius <= 0.72 clear above tabletop (y > 0.23)
      const coneRad = Math.min(0.72, (fibre.spotDiameterMm / 2) * (0.72 / SCREEN_MM_HALF));
      this.fibreConeMesh.scale.set(coneRad / 0.8, coneLen / 2.2, coneRad / 0.8);
      this.fibreConeMesh.position.set(0.55 + coneLen * 0.5, 0.95, 0);

      const key = `fibre|${cfg.n1Core}|${cfg.n2Cladding}|${cfg.fibreScreenMm}|${cfg.wavelengthNm}`;
      if (key !== this.lastKey) {
        this.lastKey = key;
        const ctx = this.screenCanvas.getContext('2d')!;
        // Authentic green/ivory 1mm + 1cm engineering graph paper texture!
        ctx.fillStyle = '#f2f7f2';
        ctx.fillRect(0, 0, 560, 300);

        const cx = 280;
        const cy = 150;
        for (let mm = -75; mm <= 75; mm++) {
          const isCm = mm % 10 === 0;
          const is5 = mm % 5 === 0;
          ctx.strokeStyle = isCm ? '#15803d' : is5 ? '#65b884' : '#b7dec5';
          ctx.lineWidth = isCm ? 1.5 : 0.7;
          const xLine = cx + mm * pxPerMm;
          if (xLine >= 0 && xLine <= 560) {
            ctx.beginPath();
            ctx.moveTo(xLine, 0);
            ctx.lineTo(xLine, 300);
            ctx.stroke();
          }
          const yLine = cy + mm * pxPerMm;
          if (yLine >= 0 && yLine <= 300) {
            ctx.beginPath();
            ctx.moveTo(0, yLine);
            ctx.lineTo(560, yLine);
            ctx.stroke();
          }
        }

        const spotPx = Math.min(144, (fibre.spotDiameterMm / 2) * pxPerMm);
        const beamHexStr = `#${hex.toString(16).padStart(6, '0')}`;
        const rC = (hex >> 16) & 255;
        const gC = (hex >> 8) & 255;
        const bC = hex & 255;
        ctx.fillStyle = `rgba(${rC}, ${gC}, ${bC}, 0.28)`;
        ctx.beginPath();
        ctx.arc(cx, cy, spotPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = beamHexStr;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 14px "IBM Plex Mono", monospace';
        ctx.fillText(`W = ${fibre.spotDiameterMm.toFixed(1)} mm (1mm/1cm grid)`, 16, 24);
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
    this.sodiumWoodTex.dispose();
    this.microHScaleTex.dispose();
    this.microVernierSliderTex.dispose();
    this.microVScaleTex.dispose();
    this.microPlateTex.dispose();
    this.screenTex.dispose();
    this.planckTex.dispose();
    this.planckFaceTex.dispose();
    this.planckTrackTex.dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  }
}
