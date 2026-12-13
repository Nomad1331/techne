import * as THREE from 'three';
import type { TerminalRef } from '@techne/engine';
import { WAVELENGTH_FILTERS, type OpticalConfig, type WavelengthFilterId } from '../data/experiments.js';
import type { ChassisObstacle, WireTerminalPose } from '../scene/wireRouter.js';

export type OpticalPickAction =
  | { kind: 'lamp-toggle' }
  | { kind: 'mounted-lens-remove' }
  | { kind: 'tray-lens-install'; filterId: WavelengthFilterId }
  | { kind: 'pd-carriage' }
  | { kind: 'terminal'; terminal: TerminalRef };

const RAIL_ORIGIN = new THREE.Vector3(0.8, 0, -0.35);
const RAIL_LEN = 4.9;
const LAMP_X = -1.95;
const LENS_X = -0.65;

function distCmToX(distCm: number): number {
  // Clamp distance [8..35 cm] cleanly onto right portion of rail [0.25..2.05]
  const norm = Math.max(0, Math.min(1, (distCm - 8) / 27));
  return 0.25 + norm * 1.8;
}

function makeRailScaleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f2631';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 96);
  ctx.lineTo(1024, 96);
  ctx.stroke();

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  for (let cm = 0; cm <= 50; cm += 2) {
    const x = 32 + (cm / 50) * (1024 - 64);
    const h = cm % 10 === 0 ? 34 : 18;
    ctx.beginPath();
    ctx.moveTo(x, 96);
    ctx.lineTo(x, 96 - h);
    ctx.stroke();
    if (cm % 10 === 0) ctx.fillText(`${cm}`, x, 42);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLensMesh(colorHex: string, isDarkCap: boolean, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const r = 0.25 * scale;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(r, 0.036 * scale, 12, 28),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.6 }),
  );
  ring.rotation.y = Math.PI / 2;
  g.add(ring);

  const discMat = isDarkCap
    ? new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.1 })
    : new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex),
        emissive: new THREE.Color(colorHex),
        emissiveIntensity: 0.25,
        roughness: 0.12,
        transparent: true,
        opacity: 0.68,
        transmission: 0.35,
      });

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.035 * scale, 24), discMat);
  disc.rotation.z = Math.PI / 2;
  g.add(disc);
  return g;
}

function tagPick(obj: THREE.Object3D, action: OpticalPickAction, label: string) {
  obj.traverse((child) => {
    child.userData.opticalAction = action;
    child.userData.hoverLabel = label;
  });
}

export class OpticalBench3D {
  readonly group = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];
  readonly terminalAnchors = new Map<TerminalRef, THREE.Object3D>();

  private readonly railTex: THREE.CanvasTexture;
  private readonly lampApertureMat: THREE.MeshStandardMaterial;
  private readonly preBeamMat: THREE.MeshBasicMaterial;
  private readonly postBeamMat: THREE.MeshBasicMaterial;
  private readonly postBeamMesh: THREE.Mesh;
  private readonly mountedLensSlot = new THREE.Group();
  private readonly pdCarriage = new THREE.Group();
  private readonly trayLensGroups = new Map<WavelengthFilterId, THREE.Group>();

  private lastOpticKey = '';

  constructor() {
    this.group.name = 'OpticalBench3D';
    this.group.position.copy(RAIL_ORIGIN);

    // 1. Brushed Anodized Optical Rail Bed
    this.railTex = makeRailScaleTexture();
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(RAIL_LEN, 0.24, 0.66),
      new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.42, metalness: 0.45 }),
    );
    rail.position.set(0, 0.12, 0);
    rail.castShadow = true;
    rail.receiveShadow = true;
    this.group.add(rail);

    const rulerStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(RAIL_LEN - 0.1, 0.16),
      new THREE.MeshBasicMaterial({ map: this.railTex }),
    );
    rulerStrip.rotation.x = -Math.PI / 2;
    rulerStrip.position.set(0, 0.242, 0.22);
    this.group.add(rulerStrip);

    // 2. Lamp Housing (-X end)
    const lampGroup = new THREE.Group();
    lampGroup.position.set(LAMP_X, 0.24, 0);
    this.group.add(lampGroup);

    const lampStand = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.18, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 }),
    );
    lampStand.position.y = 0.09;
    lampGroup.add(lampStand);

    const lampPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.55, 16),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.8 }),
    );
    lampPillar.position.y = 0.42;
    lampGroup.add(lampPillar);

    const lampBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.82, 20),
      new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.45, metalness: 0.4 }),
    );
    lampBarrel.rotation.z = Math.PI / 2;
    lampBarrel.position.set(0, 0.82, 0);
    lampBarrel.castShadow = true;
    lampGroup.add(lampBarrel);

    this.lampApertureMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e7,
      emissive: 0xffedd5,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    });
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 20), this.lampApertureMat);
    emitter.rotation.z = Math.PI / 2;
    emitter.position.set(0.41, 0.82, 0);
    lampGroup.add(emitter);

    const lampSwitch = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.12, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 }),
    );
    lampSwitch.position.set(-0.08, 1.18, 0);
    lampGroup.add(lampSwitch);
    tagPick(lampGroup, { kind: 'lamp-toggle' }, 'Optical Source Lamp (Click to Toggle ON/OFF)');
    this.interactiveObjects.push(lampGroup);

    // 3. Center Lens Carriage (Fixed at LENS_X)
    const holderGroup = new THREE.Group();
    holderGroup.position.set(LENS_X, 0.24, 0);
    this.group.add(holderGroup);

    const holderBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.14, 0.68),
      new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.5 }),
    );
    holderBase.position.y = 0.07;
    holderGroup.add(holderBase);

    const holderPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 0.55, 14),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.7 }),
    );
    holderPost.position.y = 0.35;
    holderGroup.add(holderPost);

    // U-shaped filter saddle
    const saddleRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.035, 10, 24, Math.PI * 1.25),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.65 }),
    );
    saddleRing.rotation.y = Math.PI / 2;
    saddleRing.rotation.z = -Math.PI * 0.625;
    saddleRing.position.set(0, 0.82, 0);
    holderGroup.add(saddleRing);

    this.mountedLensSlot.position.set(0, 0.82, 0);
    holderGroup.add(this.mountedLensSlot);

    // 4. Removable Spare Lens Rack cleanly staged along center front of optical rail (well clear of PHY 8240D)
    const rack = new THREE.Mesh(
      new THREE.BoxGeometry(3.55, 0.12, 0.54),
      new THREE.MeshStandardMaterial({ color: 0x161c24, roughness: 0.6 }),
    );
    rack.position.set(0.05, 0.06, 0.86);
    rack.receiveShadow = true;
    this.group.add(rack);

    WAVELENGTH_FILTERS.forEach((opt, i) => {
      const slotX = -1.45 + i * 0.5;
      const trayItem = makeLensMesh(opt.colorHex, opt.id === 'dark', 0.88);
      trayItem.position.set(slotX, 0.35, 0.86);
      trayItem.rotation.y = Math.PI / 2;
      tagPick(
        trayItem,
        { kind: 'tray-lens-install', filterId: opt.id },
        `Insert ${opt.label} Lens into Optical Holder`,
      );
      this.trayLensGroups.set(opt.id, trayItem);
      this.interactiveObjects.push(trayItem);
      this.group.add(trayItem);
    });

    // 5. Photodiode Receiver Carriage (Slidable)
    this.pdCarriage.position.set(distCmToX(15), 0.24, 0);
    this.group.add(this.pdCarriage);

    const pdStand = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.16, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 }),
    );
    pdStand.position.y = 0.08;
    this.pdCarriage.add(pdStand);

    const pdPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.08, 0.55, 14),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.75 }),
    );
    pdPillar.position.y = 0.4;
    this.pdCarriage.add(pdPillar);

    const pdHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.56, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.42, metalness: 0.35 }),
    );
    pdHousing.position.y = 0.82;
    pdHousing.castShadow = true;
    this.pdCarriage.add(pdHousing);

    const pdWindow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.05, 20),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.1, metalness: 0.55 }),
    );
    pdWindow.rotation.z = Math.PI / 2;
    pdWindow.position.set(-0.22, 0.82, 0);
    this.pdCarriage.add(pdWindow);

    // Anode (-) and Cathode (+) BOTH on front (+Z) face skirt of Photodiode Box
    const makePdPost = (xOff: number, color: number, term: TerminalRef, label: string) => {
      const pGroup = new THREE.Group();
      pGroup.position.set(xOff, 0.62, 0.28);
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.064, 0.14, 12),
        new THREE.MeshStandardMaterial({ color, roughness: 0.35 }),
      );
      col.rotation.x = Math.PI / 2;
      col.position.z = 0.06;
      pGroup.add(col);
      tagPick(pGroup, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(pGroup);
      this.pdCarriage.add(pGroup);

      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0, 0.14);
      pGroup.add(anchor);
      this.terminalAnchors.set(term, anchor);
    };

    makePdPost(-0.14, 0x111827, 'OPTICS:PD_ANODE', 'OPTICS:PD_ANODE (Black)');
    makePdPost(0.14, 0xdc2626, 'OPTICS:PD_CATHODE', 'OPTICS:PD_CATHODE (Red)');

    // 6. Dual Volumetric Beam Cones (Pre-lens broadband + Post-lens filtered!)
    this.preBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfff3d6,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const preLen = LENS_X - (LAMP_X + 0.42);
    const preBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.19, preLen, 20, 1, true), this.preBeamMat);
    preBeam.rotation.z = Math.PI / 2;
    preBeam.position.set((LAMP_X + 0.42 + LENS_X) * 0.5, 1.06, 0);
    this.group.add(preBeam);

    this.postBeamMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.postBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.27, 1, 20, 1, true), this.postBeamMat);
    this.postBeamMesh.rotation.z = Math.PI / 2;
    this.group.add(this.postBeamMesh);
  }

  sync(optics: OpticalConfig) {
    const pdX = distCmToX(optics.distanceCm);
    this.pdCarriage.position.x = pdX;

    // Position downstream beam cleanly from Lens -> PD aperture
    const startX = LENS_X + 0.04;
    const endX = pdX - 0.23;
    const postLen = Math.max(0.2, endX - startX);
    this.postBeamMesh.scale.set(1, postLen, 1);
    this.postBeamMesh.position.set((startX + endX) * 0.5, 1.06, 0);

    const activeOpt = WAVELENGTH_FILTERS.find((f) => f.id === optics.filterId);
    const intensityNorm = Math.max(0.2, Math.min(1, optics.irradianceMwCm2 / 25));

    this.lampApertureMat.emissiveIntensity = optics.lampOn ? 1.8 * intensityNorm : 0.05;
    this.preBeamMat.opacity = optics.lampOn ? 0.22 * intensityNorm : 0;

    const beamBlocked = !optics.lampOn || (optics.lensInstalled && optics.filterId === 'dark');
    if (beamBlocked) {
      this.postBeamMat.opacity = 0;
    } else if (!optics.lensInstalled) {
      this.postBeamMat.color.setHex(0xfff7e6);
      this.postBeamMat.opacity = 0.28 * intensityNorm;
    } else {
      this.postBeamMat.color.set(activeOpt?.colorHex ?? '#3b82f6');
      this.postBeamMat.opacity = 0.38 * intensityNorm;
    }

    const opticKey = `${optics.lensInstalled}|${optics.filterId}`;
    if (opticKey !== this.lastOpticKey) {
      this.lastOpticKey = opticKey;
      this.mountedLensSlot.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      this.mountedLensSlot.clear();

      if (optics.lensInstalled && activeOpt) {
        const mounted = makeLensMesh(activeOpt.colorHex, activeOpt.id === 'dark', 1.2);
        tagPick(
          mounted,
          { kind: 'mounted-lens-remove' },
          `Mounted ${activeOpt.label} Lens (Click to Remove)`,
        );
        // Push updated child interactables cleanly
        this.mountedLensSlot.add(mounted);
      }

      // Lift/hide active filter from rack tray so physical conservation holds (it's IN the beam slot!)
      this.trayLensGroups.forEach((grp, id) => {
        const isInHolder = optics.lensInstalled && optics.filterId === id;
        grp.visible = !isInHolder;
      });
    }
  }

  getTerminalPoses(): Map<TerminalRef, WireTerminalPose> {
    this.group.updateMatrixWorld(true);
    const out = new Map<TerminalRef, WireTerminalPose>();
    const normal = new THREE.Vector3(0, -0.08, 1).normalize();
    this.terminalAnchors.forEach((anchor, term) => {
      out.set(term, {
        position: anchor.getWorldPosition(new THREE.Vector3()),
        normal: normal.clone(),
        isBreadboard: false,
      });
    });
    return out;
  }

  getObstacles(): ChassisObstacle[] {
    this.group.updateMatrixWorld(true);
    const ox = RAIL_ORIGIN.x;
    const oy = RAIL_ORIGIN.y;
    const oz = RAIL_ORIGIN.z;
    return [
      {
        id: 'OPTICAL_RAIL_AND_BEAM',
        box: new THREE.Box3(
          new THREE.Vector3(ox - RAIL_LEN * 0.5, oy, oz - 0.45),
          new THREE.Vector3(ox + RAIL_LEN * 0.5, oy + 1.45, oz + 0.38),
        ),
        allowTopPass: false,
      },
      {
        id: 'OPTICAL_LENS_TRAY',
        box: new THREE.Box3(
          new THREE.Vector3(ox - 1.75, oy, oz + 0.52),
          new THREE.Vector3(ox + 1.85, oy + 0.62, oz + 1.18),
        ),
        allowTopPass: true,
      },
    ];
  }

  getInteractiveTargets(): THREE.Object3D[] {
    return [...this.interactiveObjects, ...this.mountedLensSlot.children];
  }

  dispose() {
    this.railTex.dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  }
}
