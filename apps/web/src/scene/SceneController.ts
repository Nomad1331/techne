import * as THREE from 'three';
import { buildBenchMatTexture, buildLabEnvironment } from './env.js';

export type CameraPresetId = 'overview' | 'breadboard' | 'psu' | 'optics' | 'dmm' | 'ac_bench' | 'mech_rig' | 'mech_top';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  overview: { id: 'overview', label: 'Bench', position: [-0.15, 10.1, 16.5], target: [-0.25, 0.65, -0.25] },
  breadboard: { id: 'breadboard', label: 'Breadboard', position: [0.2, 6.4, 4.9], target: [0.2, 0.22, 0.95] },
  psu: { id: 'psu', label: 'PHY 8240D', position: [-5.0, 2.55, 5.2], target: [-5.0, 1.2, -0.75] },
  optics: { id: 'optics', label: 'Optical Rail', position: [0.8, 3.25, 4.95], target: [0.8, 0.72, -0.35] },
  dmm: { id: 'dmm', label: 'DMM', position: [4.6, 4.3, 3.8], target: [4.6, 0.45, 0.4] },
  ac_bench: { id: 'ac_bench', label: 'AC Rack', position: [0.25, 4.6, 8.8], target: [0.25, 0.75, -0.1] },
  mech_rig: { id: 'mech_rig', label: 'Rig View', position: [0.0, 3.15, 8.35], target: [0.0, 1.25, 0.0] },
  mech_top: { id: 'mech_top', label: 'Dial View', position: [0.0, 6.25, 3.65], target: [0.0, 1.32, 0.0] },
};

export interface InteractivePickHandler {
  onPointerMove?: (raycaster: THREE.Raycaster, ndc: THREE.Vector2, event: PointerEvent) => string | null;
  onPointerDown?: (raycaster: THREE.Raycaster, ndc: THREE.Vector2, event: PointerEvent) => boolean;
  onPointerDrag?: (raycaster: THREE.Raycaster, ndc: THREE.Vector2, event: PointerEvent) => boolean;
  onPointerUp?: (event: PointerEvent) => void;
  onUpdate?: (dt: number) => void;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Typed Three.js lab bench controller managing one WebGLRenderer, studio PMREM lighting,
 * ESD tabletop, camera orbit/zoom/presets, and modular instrument raycasting.
 */
export class SceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly benchRoot = new THREE.Group();

  private readonly container: HTMLElement;
  private readonly envMap: THREE.Texture;
  private readonly matTexture: THREE.CanvasTexture;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly clock = new THREE.Clock();

  private pickHandler: InteractivePickHandler | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private rafId = 0;
  private disposed = false;

  // Spherical orbit around current target
  private target = new THREE.Vector3(...CAMERA_PRESETS.overview.target);
  private targetGoal = new THREE.Vector3(...CAMERA_PRESETS.overview.target);
  private spherical = new THREE.Spherical();
  private sphericalGoal = new THREE.Spherical();
  private transition = 1;

  private dragMode: 'none' | 'orbit' | 'pan' | 'instrument' = 'none';
  private lastPointer = { x: 0, y: 0 };

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x080a0d, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080a0d);
    this.envMap = buildLabEnvironment(this.renderer);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.95;

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 120);

    const initPos = new THREE.Vector3(...CAMERA_PRESETS.overview.position);
    this.spherical.setFromVector3(initPos.clone().sub(this.target));
    this.sphericalGoal.copy(this.spherical);
    this.camera.position.copy(initPos);
    this.camera.lookAt(this.target);

    this.matTexture = buildBenchMatTexture();
    this.buildLightsAndTable();
    this.scene.add(this.benchRoot);

    this.attachEvents();
    this.resize();
    this.loop();
  }

  private buildLightsAndTable(): void {
    const hemi = new THREE.HemisphereLight(0xdce8f7, 0x1e222b, 0.55);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff4e4, 1.9);
    key.position.set(6, 13, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 35;
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xa7c8f5, 0.65);
    fill.position.set(-8, 6, -5);
    this.scene.add(fill);

    // Lab Bench Surface (wooden/anodized base + ESD anti-static mat)
    const deskBase = new THREE.Mesh(
      new THREE.BoxGeometry(17.5, 0.4, 10.5),
      new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.72, metalness: 0.18 }),
    );
    deskBase.position.set(0, -0.22, 0);
    deskBase.receiveShadow = true;
    this.scene.add(deskBase);

    const esdMat = new THREE.Mesh(
      new THREE.BoxGeometry(16.6, 0.04, 9.6),
      new THREE.MeshStandardMaterial({
        map: this.matTexture,
        roughness: 0.85,
        metalness: 0.04,
      }),
    );
    esdMat.position.set(0, -0.01, 0);
    esdMat.receiveShadow = true;
    this.scene.add(esdMat);
  }

  setPickHandler(handler: InteractivePickHandler | null): void {
    this.pickHandler = handler;
  }

  focusPreset(id: CameraPresetId): void {
    const p = CAMERA_PRESETS[id];
    this.targetGoal.set(...p.target);
    const offset = new THREE.Vector3(...p.position).sub(this.targetGoal);
    this.sphericalGoal.setFromVector3(offset);
    this.transition = 0;
  }

  private updateNdc(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    this.ndc.y = -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    this.lastPointer = { x: e.clientX, y: e.clientY };
    this.updateNdc(e);

    if (e.button === 0 && !e.shiftKey && this.pickHandler?.onPointerDown?.(this.raycaster, this.ndc, e)) {
      this.dragMode = 'instrument';
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }

    this.dragMode = e.button === 2 || e.shiftKey ? 'pan' : 'orbit';
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer = { x: e.clientX, y: e.clientY };
    this.updateNdc(e);

    if (this.dragMode === 'instrument') {
      this.pickHandler?.onPointerDrag?.(this.raycaster, this.ndc, e);
      return;
    }

    if (this.dragMode === 'orbit') {
      this.sphericalGoal.theta -= dx * 0.0065;
      this.sphericalGoal.phi = clamp(this.sphericalGoal.phi - dy * 0.0055, 0.14, 1.42);
      this.transition = 1;
      this.spherical.copy(this.sphericalGoal);
      return;
    }

    if (this.dragMode === 'pan') {
      const panSpeed = this.spherical.radius * 0.0014;
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
      const camUp = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
      const forward = new THREE.Vector3().crossVectors(this.camera.up, right).normalize();
      this.targetGoal.addScaledVector(right, -dx * panSpeed);
      if (this.targetGoal.y > 0.9) {
        // Vertical pan aligned to screen plane when inspecting tall mechanics stands
        this.targetGoal.addScaledVector(camUp, dy * panSpeed);
      } else {
        this.targetGoal.addScaledVector(forward, dy * panSpeed);
      }
      this.targetGoal.x = clamp(this.targetGoal.x, -7, 7);
      this.targetGoal.y = clamp(this.targetGoal.y, 0.2, 2.8);
      this.targetGoal.z = clamp(this.targetGoal.z, -5, 5);
      this.target.copy(this.targetGoal);
      return;
    }

    const cursor = this.pickHandler?.onPointerMove?.(this.raycaster, this.ndc, e);
    this.renderer.domElement.style.cursor = cursor ?? 'grab';
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (this.dragMode === 'instrument') {
      this.pickHandler?.onPointerUp?.(e);
    }
    this.dragMode = 'none';
    if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    }
    this.renderer.domElement.style.cursor = 'grab';
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.sphericalGoal.radius = clamp(this.sphericalGoal.radius * (1 + e.deltaY * 0.001), 2.5, 22);
    this.spherical.radius = this.sphericalGoal.radius;
  };

  private readonly onContextMenu = (e: MouseEvent) => e.preventDefault();

  private readonly resize = () => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (!this.disposed) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private attachEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('resize', this.resize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
  }

  private loop = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + dt * 2.6);
      const k = easeOutCubic(this.transition);
      this.target.lerp(this.targetGoal, k);
      this.spherical.radius = THREE.MathUtils.lerp(this.spherical.radius, this.sphericalGoal.radius, k);
      this.spherical.phi = THREE.MathUtils.lerp(this.spherical.phi, this.sphericalGoal.phi, k);
      this.spherical.theta = THREE.MathUtils.lerp(this.spherical.theta, this.sphericalGoal.theta, k);
    }

    const pos = new THREE.Vector3().setFromSpherical(this.spherical).add(this.target);
    this.camera.position.copy(pos);
    this.camera.lookAt(this.target);

    this.pickHandler?.onUpdate?.(dt);
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('resize', this.resize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.envMap.dispose();
    this.matTexture.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
