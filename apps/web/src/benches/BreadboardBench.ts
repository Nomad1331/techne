import * as THREE from 'three';
import {
  resolveBreadboardStrip,
  type CircuitComponent,
  type TerminalRef,
} from '@techne/engine';
import type { ChassisObstacle, WireTerminalPose } from '../scene/wireRouter.js';

export interface BreadboardPickResult {
  kind: 'hole' | 'component';
  id: string;
  label: string;
}

const COLS = 63;
const PITCH = 0.092; // 2.54mm scaled cleanly to 3D bench units
const BOARD_W = (COLS + 3) * PITCH; // ~6.07
const BOARD_H = 0.22;
const BOARD_D = 2.15;

// Breadboard positioned cleanly center-front on bench when Breadboard experiments run
export const BREADBOARD_CENTER = new THREE.Vector3(0.2, 0, 0.95);

// 10 matrix rows (E..A upper, F..J lower) + 4 rails (TOP+, TOP-, BOT+, BOT-)
const MATRIX_ROWS = ['E', 'D', 'C', 'B', 'A'] as const;
const MATRIX_ROWS_BOT = ['F', 'G', 'H', 'I', 'J'] as const;

// Note: z increases toward front (+Z = camera side). Put TOP- / TOP+ near back (-Z), J..F mid-front, BOT+ / BOT- front (+Z)
const ROW_Z: Record<string, number> = {
  'TOP-': -0.86,
  'TOP+': -0.74,
  A: -0.56,
  B: -0.468,
  C: -0.376,
  D: -0.284,
  E: -0.192,
  // Center DIP trench at z = 0
  F: 0.192,
  G: 0.284,
  H: 0.376,
  I: 0.468,
  J: 0.56,
  'BOT+': 0.74,
  'BOT-': 0.86,
};

const EIA_COLORS = [
  0x111827, // 0 black
  0x78350f, // 1 brown
  0xdc2626, // 2 red
  0xf97316, // 3 orange
  0xeab308, // 4 yellow
  0x16a34a, // 5 green
  0x2563eb, // 6 blue
  0x9333ea, // 7 violet
  0x6b7280, // 8 grey
  0xf8fafc, // 9 white
];

function resistorBands(ohms: number): [number, number, number, number] {
  const safe = Math.max(1, Math.round(ohms));
  const str = String(safe);
  if (str.length === 1) {
    return [EIA_COLORS[safe], EIA_COLORS[0], EIA_COLORS[0], 0xd4af37];
  }
  const d1 = Number(str[0]);
  const d2 = Number(str[1]);
  const mul = Math.max(0, Math.min(7, str.length - 2));
  return [EIA_COLORS[d1] ?? 0x78350f, EIA_COLORS[d2] ?? 0x111827, EIA_COLORS[mul] ?? 0xdc2626, 0xd4af37];
}

function holeLocalPos(ref: TerminalRef): THREE.Vector3 | null {
  const up = ref.trim().toUpperCase();
  const m = up.match(/^([A-J])(\d{1,3})$/);
  if (m) {
    const row = m[1];
    const col = Number(m[2]);
    if (col < 1 || col > COLS) return null;
    const x = (col - (COLS + 1) / 2) * PITCH;
    const z = ROW_Z[row];
    return new THREE.Vector3(x, BOARD_H + 0.005, z);
  }

  const r = up.match(/^(TOP\+|TOP-|BOT\+|BOT-)(?::(\d{1,2}))?$/);
  if (r) {
    const rail = r[1];
    const idx = r[2] ? Number(r[2]) : 1;
    if (idx < 1 || idx > 50) return null;
    // Map rail index 1..50 evenly across 5-pin groups with small gaps (cols 2..60)
    const groupIdx = Math.floor((idx - 1) / 5);
    const inGroup = (idx - 1) % 5;
    const colFloat = 2.5 + groupIdx * 6 + inGroup;
    const x = (colFloat - (COLS + 1) / 2) * PITCH;
    const z = ROW_Z[rail];
    return new THREE.Vector3(x, BOARD_H + 0.005, z);
  }
  return null;
}

function makeBoardSilkscreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 768;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#e6e9ef';
  ctx.fillRect(0, 0, c.width, c.height);

  const toPxX = (xLocal: number) => ((xLocal / BOARD_W) + 0.5) * c.width;
  const toPxY = (zLocal: number) => ((zLocal / BOARD_D) + 0.5) * c.height;

  // Center trench trough shadow
  ctx.fillStyle = '#cfd5df';
  ctx.fillRect(28, toPxY(-0.085), c.width - 56, toPxY(0.085) - toPxY(-0.085));

  // Red (+) & Blue (-) power rail stripes
  const drawStripe = (zOffset: number, color: string, sign: string) => {
    const py = toPxY(zOffset);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, py);
    ctx.lineTo(c.width - 64, py);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = 'bold 22px "IBM Plex Mono", monospace';
    ctx.fillText(sign, 26, py + 7);
    ctx.fillText(sign, c.width - 48, py + 7);
  };
  drawStripe(-0.96, '#2563eb', '-');
  drawStripe(-0.65, '#dc2626', '+');
  drawStripe(0.65, '#dc2626', '+');
  drawStripe(0.96, '#2563eb', '-');

  // Column markings every 5 columns & row letters
  ctx.fillStyle = '#475569';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  for (let col = 1; col <= COLS; col++) {
    if (col === 1 || col % 5 === 0) {
      const x = toPxX((col - (COLS + 1) / 2) * PITCH);
      ctx.fillText(String(col), x, toPxY(-0.11));
      ctx.fillText(String(col), x, toPxY(0.145));
    }
  }

  ctx.textAlign = 'right';
  for (const row of [...MATRIX_ROWS, ...MATRIX_ROWS_BOT]) {
    const y = toPxY(ROW_Z[row]);
    ctx.fillText(row, 48, y + 6);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class BreadboardBench3D {
  readonly group = new THREE.Group();
  private readonly silkTex: THREE.CanvasTexture;
  private readonly topPickPlane: THREE.Mesh;
  private readonly holeMap: Array<{ ref: TerminalRef; strip: string; pos: THREE.Vector3 }> = [];
  private readonly holeInstances: THREE.InstancedMesh;
  private readonly hoverGlowInstances: THREE.InstancedMesh;
  private readonly originBeacon: THREE.Mesh;

  private readonly componentsGroup = new THREE.Group();
  private readonly holeGlowColor = new THREE.Color(0x3fe4ff);
  private readonly originGlowColor = new THREE.Color(0x22e56b);

  private componentMeshes: THREE.Object3D[] = [];
  private compObstacles: ChassisObstacle[] = [];

  private lastHoveredStrip: string | null = null;
  private lastSelectedHole: TerminalRef | null = null;
  private lastCompSig = '';
  private lastHoverId: string | null = null;
  private lastSelectedCompId: string | null = null;

  constructor() {
    this.group.name = 'Breadboard830';
    this.group.position.copy(BREADBOARD_CENTER);

    this.silkTex = makeBoardSilkscreenTexture();

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_W, BOARD_H, BOARD_D),
      new THREE.MeshStandardMaterial({ map: this.silkTex, roughness: 0.45, metalness: 0.05 }),
    );
    body.position.y = BOARD_H * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    this.group.add(body);

    const rubberFeetMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_W + 0.08, 0.04, BOARD_D + 0.08),
      rubberFeetMat,
    );
    trim.position.y = 0.02;
    this.group.add(trim);

    // Build all 830 logical hole positions
    const allRefs: TerminalRef[] = [];
    for (let c = 1; c <= COLS; c++) {
      for (const r of [...MATRIX_ROWS, ...MATRIX_ROWS_BOT]) {
        allRefs.push(`${r}${c}`);
      }
    }
    for (const rail of ['TOP+', 'TOP-', 'BOT+', 'BOT-'] as const) {
      for (let i = 1; i <= 50; i++) {
        allRefs.push(`${rail}:${i}`);
      }
    }

    const dummy = new THREE.Object3D();
    this.holeInstances = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.038, 0.008, 0.038),
      new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.6, metalness: 0.4 }),
      allRefs.length,
    );
    this.holeInstances.position.y = 0.001;

    allRefs.forEach((ref, i) => {
      const pos = holeLocalPos(ref);
      const strip = resolveBreadboardStrip(ref) ?? '';
      if (!pos) return;
      this.holeMap.push({ ref, strip, pos });
      dummy.position.copy(pos);
      dummy.updateMatrix();
      this.holeInstances.setMatrixAt(i, dummy.matrix);
    });
    this.holeInstances.instanceMatrix.needsUpdate = true;
    this.group.add(this.holeInstances);

    // Strip hover glow rings (up to 50 for full power bus or 5 for strip)
    this.hoverGlowInstances = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.026, 0.042, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
      64,
    );
    this.hoverGlowInstances.rotation.x = -Math.PI / 2;
    this.hoverGlowInstances.position.y = BOARD_H + 0.009;
    this.hoverGlowInstances.count = 0;
    this.group.add(this.hoverGlowInstances);

    this.originBeacon = new THREE.Mesh(
      new THREE.RingGeometry(0.03, 0.052, 20),
      new THREE.MeshBasicMaterial({ color: this.originGlowColor, side: THREE.DoubleSide }),
    );
    this.originBeacon.rotation.x = -Math.PI / 2;
    this.originBeacon.visible = false;
    this.group.add(this.originBeacon);

    // Fast invisible top surface plane for O(1) breadboard grid picking
    this.topPickPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_W, BOARD_D),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.topPickPlane.rotation.x = -Math.PI / 2;
    this.topPickPlane.position.y = BOARD_H + 0.01;
    this.group.add(this.topPickPlane);
    this.group.add(this.componentsGroup);
  }

  getHolePoses(): Map<TerminalRef, WireTerminalPose> {
    const out = new Map<TerminalRef, WireTerminalPose>();
    const up = new THREE.Vector3(0, 1, 0);
    for (const h of this.holeMap) {
      out.set(h.ref, {
        position: h.pos.clone().add(BREADBOARD_CENTER),
        normal: up.clone(),
        isBreadboard: true,
      });
    }
    return out;
  }

  getObstacles(): ChassisObstacle[] {
    if (!this.group.visible) return [];
    return [
      {
        id: 'BREADBOARD_830',
        box: new THREE.Box3(
          new THREE.Vector3(
            BREADBOARD_CENTER.x - BOARD_W * 0.5,
            0,
            BREADBOARD_CENTER.z - BOARD_D * 0.5,
          ),
          new THREE.Vector3(
            BREADBOARD_CENTER.x + BOARD_W * 0.5,
            BOARD_H,
            BREADBOARD_CENTER.z + BOARD_D * 0.5,
          ),
        ),
        allowTopPass: true,
      },
      ...this.compObstacles,
    ];
  }

  pick(raycaster: THREE.Raycaster): BreadboardPickResult | null {
    if (!this.group.visible) return null;

    // Priority 1: hovered component body
    const compHits = raycaster.intersectObjects(this.componentMeshes, true);
    if (compHits.length > 0) {
      const d = compHits[0].object.userData;
      if (d.pickComponentId) {
        return { kind: 'component', id: d.pickComponentId, label: d.pickLabel ?? d.pickComponentId };
      }
    }

    // Priority 2: snap to closest breadboard hole in O(1)
    const planeHits = raycaster.intersectObject(this.topPickPlane, false);
    if (planeHits.length > 0) {
      const localPt = planeHits[0].point.clone().sub(BREADBOARD_CENTER);
      let best: { ref: TerminalRef; distSq: number } | null = null;
      for (const h of this.holeMap) {
        const dx = h.pos.x - localPt.x;
        const dz = h.pos.z - localPt.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.055 * 0.055 && (!best || d2 < best.distSq)) {
          best = { ref: h.ref, distSq: d2 };
        }
      }
      if (best) {
        const strip = resolveBreadboardStrip(best.ref) ?? '';
        return { kind: 'hole', id: best.ref, label: `${best.ref} (${strip})` };
      }
    }

    return null;
  }

  sync(
    components: CircuitComponent[],
    selectedHole: TerminalRef | null,
    hoveredId: string | null,
    selectedComponentId: string | null,
  ) {
    // 1. Update selected hole beacon
    if (selectedHole !== this.lastSelectedHole) {
      this.lastSelectedHole = selectedHole;
      const local = selectedHole ? holeLocalPos(selectedHole) : null;
      if (local) {
        this.originBeacon.position.set(local.x, BOARD_H + 0.012, local.z);
        this.originBeacon.visible = true;
      } else {
        this.originBeacon.visible = false;
      }
    }

    // 2. Update internal conductive strip glow when hovering a breadboard hole
    const hoveredStrip = hoveredId ? resolveBreadboardStrip(hoveredId.split(' ')[0]) : null;
    if (hoveredStrip !== this.lastHoveredStrip) {
      this.lastHoveredStrip = hoveredStrip;
      if (!hoveredStrip) {
        this.hoverGlowInstances.count = 0;
      } else {
        let count = 0;
        const m = new THREE.Matrix4();
        for (const h of this.holeMap) {
          if (h.strip === hoveredStrip && count < 64) {
            m.makeTranslation(h.pos.x, -h.pos.z, 0);
            this.hoverGlowInstances.setMatrixAt(count, m);
            this.hoverGlowInstances.setColorAt(count, this.holeGlowColor);
            count++;
          }
        }
        this.hoverGlowInstances.count = count;
        this.hoverGlowInstances.instanceMatrix.needsUpdate = true;
        if (this.hoverGlowInstances.instanceColor) {
          this.hoverGlowInstances.instanceColor.needsUpdate = true;
        }
      }
    }

    // 3. Rebuild 3D pluggable breadboard components when values/pins/selection change
    const compSig = JSON.stringify(
      components.map((c) => [
        c.id,
        c.kind,
        c.pins,
        'resistanceOhms' in c ? c.resistanceOhms : 0,
        'capacitanceF' in c ? c.capacitanceF : 0,
        'inductanceH' in c ? c.inductanceH : 0,
        'zenerVoltageV' in c ? c.zenerVoltageV : 0,
        'closed' in c ? c.closed : false,
      ]),
    );
    if (
      compSig !== this.lastCompSig ||
      hoveredId !== this.lastHoverId ||
      selectedComponentId !== this.lastSelectedCompId
    ) {
      this.lastCompSig = compSig;
      this.lastHoverId = hoveredId;
      this.lastSelectedCompId = selectedComponentId;
      this.rebuildComponents(components, hoveredId, selectedComponentId);
    }
  }

  private clearComponents() {
    this.componentsGroup.traverse((obj) => {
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
    this.componentsGroup.clear();
    this.componentMeshes = [];
    this.compObstacles = [];
  }

  private rebuildComponents(
    components: CircuitComponent[],
    hoveredId: string | null,
    selectedCompId: string | null,
  ) {
    this.clearComponents();

    const leadMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.9 });

    for (const comp of components) {
      const p0 = holeLocalPos(comp.pins[0]);
      const p1 = holeLocalPos(comp.pins[1]);
      if (!p0 || !p1) continue; // External components handled by OpticalBench

      const isActive = hoveredId === comp.id || selectedCompId === comp.id;
      const compGroup = new THREE.Group();
      const label =
        comp.kind === 'resistor'
          ? `${comp.id} (${comp.resistanceOhms} Ω)`
          : comp.kind === 'capacitor'
            ? `${comp.id} (${(comp.capacitanceF * 1e6).toFixed(2)} μF)`
            : comp.kind === 'inductor'
              ? `${comp.id} (${(comp.inductanceH * 1e3).toFixed(1)} mH)`
              : comp.kind === 'zener'
                ? `${comp.id} (Zener ${comp.zenerVoltageV}V)`
                : comp.kind === 'switch'
                  ? `${comp.id} (${comp.closed ? 'CLOSED' : 'OPEN'})`
                  : `${comp.id} (${comp.kind})`;

      const dir = p1.clone().sub(p0);
      const len = dir.length();
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const yaw = Math.atan2(dir.x, dir.z);
      const isThreePin = comp.kind === 'bjt_npn' || comp.kind === 'mosfet_n';
      const bodyY = BOARD_H + (isThreePin ? 0.16 : 0.125);
      const radiusLead = 0.0105;

      const addPinLead = (p: THREE.Vector3, targetY = bodyY) => {
        const legH = targetY - BOARD_H;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(radiusLead, radiusLead, legH, 8), leadMat);
        leg.position.set(p.x, BOARD_H + legH * 0.5, p.z);
        compGroup.add(leg);

        const knuckle = new THREE.Mesh(new THREE.SphereGeometry(radiusLead * 1.05, 8, 8), leadMat);
        knuckle.position.set(p.x, targetY, p.z);
        compGroup.add(knuckle);
      };

      const bodyHolder = new THREE.Group();
      if (isThreePin && comp.pins[2]) {
        const p2 = holeLocalPos(comp.pins[2]);
        const allPins = p2 ? [p0, p1, p2] : [p0, p1];
        const cx = allPins.reduce((acc, p) => acc + p.x, 0) / allPins.length;
        const cz = allPins.reduce((acc, p) => acc + p.z, 0) / allPins.length;
        const bodyBottom = new THREE.Vector3(cx, bodyY, cz);

        for (const pt of allPins) {
          const shoulder = new THREE.Vector3(pt.x, BOARD_H + 0.08, pt.z);
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(radiusLead, radiusLead, 0.08, 8), leadMat);
          leg.position.set(pt.x, BOARD_H + 0.04, pt.z);
          compGroup.add(leg);

          const knuckle = new THREE.Mesh(new THREE.SphereGeometry(radiusLead * 1.05, 8, 8), leadMat);
          knuckle.position.copy(shoulder);
          compGroup.add(knuckle);

          const toCenter = bodyBottom.clone().sub(shoulder);
          const sLen = toCenter.length();
          if (sLen > 1e-3) {
            const slanted = new THREE.Mesh(new THREE.CylinderGeometry(radiusLead, radiusLead, sLen, 8), leadMat);
            slanted.position.copy(shoulder).addScaledVector(toCenter, 0.5);
            slanted.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toCenter.normalize());
            compGroup.add(slanted);
          }
        }
        bodyHolder.position.set(cx, bodyY, cz);
        bodyHolder.rotation.y = yaw;
      } else {
        addPinLead(p0);
        addPinLead(p1);
        const bridgeLead = new THREE.Mesh(
          new THREE.CylinderGeometry(radiusLead, radiusLead, Math.max(0.05, len), 8),
          leadMat,
        );
        bridgeLead.position.set(mid.x, bodyY, mid.z);
        bridgeLead.rotation.x = Math.PI / 2;
        bridgeLead.rotation.z = -yaw;
        compGroup.add(bridgeLead);

        bodyHolder.position.set(mid.x, bodyY, mid.z);
        bodyHolder.rotation.y = yaw;
      }

      if (comp.kind === 'resistor') {
        const resMat = new THREE.MeshStandardMaterial({
          color: comp.id === 'RL' ? 0x60a5fa : 0xd6b585,
          roughness: 0.42,
          emissive: isActive ? 0x3fe4ff : 0x000000,
          emissiveIntensity: isActive ? 0.4 : 0,
        });
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.24, 14), resMat);
        cyl.rotation.x = Math.PI / 2;
        cyl.castShadow = true;
        bodyHolder.add(cyl);

        const bands = resistorBands(comp.resistanceOhms);
        const offsets = [-0.08, -0.03, 0.02, 0.075];
        bands.forEach((col, idx) => {
          const band = new THREE.Mesh(
            new THREE.CylinderGeometry(0.0465, 0.0465, 0.022, 14),
            new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 }),
          );
          band.rotation.x = Math.PI / 2;
          band.position.z = offsets[idx];
          bodyHolder.add(band);
        });
      } else if (comp.kind === 'capacitor') {
        const capBody = new THREE.Mesh(
          new THREE.CylinderGeometry(0.062, 0.062, 0.2, 16),
          new THREE.MeshStandardMaterial({
            color: 0x2563eb,
            roughness: 0.32,
            emissive: isActive ? 0x3fe4ff : 0x000000,
            emissiveIntensity: isActive ? 0.35 : 0,
          }),
        );
        capBody.rotation.x = Math.PI / 2;
        capBody.castShadow = true;
        bodyHolder.add(capBody);

        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.064, 0.064, 0.035, 16),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 }),
        );
        stripe.rotation.x = Math.PI / 2;
        stripe.position.z = 0.065;
        bodyHolder.add(stripe);
      } else if (comp.kind === 'inductor') {
        const coil = new THREE.Mesh(
          new THREE.CylinderGeometry(0.058, 0.058, 0.22, 16),
          new THREE.MeshStandardMaterial({
            color: 0xd97706,
            roughness: 0.28,
            metalness: 0.72,
            emissive: isActive ? 0x3fe4ff : 0x000000,
            emissiveIntensity: isActive ? 0.35 : 0,
          }),
        );
        coil.rotation.x = Math.PI / 2;
        coil.castShadow = true;
        bodyHolder.add(coil);

        for (const endZ of [-0.1, 0.1]) {
          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.068, 0.068, 0.025, 16),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
          );
          cap.rotation.x = Math.PI / 2;
          cap.position.z = endZ;
          bodyHolder.add(cap);
        }
      } else if (comp.kind === 'zener' || comp.kind === 'diode') {
        const diodeBody = new THREE.Mesh(
          new THREE.CylinderGeometry(0.042, 0.042, 0.22, 14),
          new THREE.MeshStandardMaterial({
            color: comp.kind === 'zener' ? 0xea580c : 0x1e293b,
            roughness: 0.35,
            emissive: isActive ? 0x3fe4ff : 0x000000,
            emissiveIntensity: isActive ? 0.4 : 0,
          }),
        );
        diodeBody.rotation.x = Math.PI / 2;
        diodeBody.castShadow = true;
        bodyHolder.add(diodeBody);

        const cathodeRing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14),
          new THREE.MeshStandardMaterial({ color: comp.kind === 'zener' ? 0x0f172a : 0xe2e8f0, roughness: 0.3 }),
        );
        cathodeRing.rotation.x = Math.PI / 2;
        cathodeRing.position.z = 0.072;
        bodyHolder.add(cathodeRing);
      } else if ((comp.kind === 'bjt_npn' || comp.kind === 'mosfet_n') && comp.pins[2]) {
        const pkgMat = new THREE.MeshStandardMaterial({
          color: comp.kind === 'mosfet_n' ? 0x334155 : 0x111827,
          roughness: 0.45,
          emissive: isActive ? 0x3fe4ff : 0x000000,
          emissiveIntensity: isActive ? 0.4 : 0,
        });
        const pkg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.068, 0.068, 0.14, 12, 1, false, 0, Math.PI),
          pkgMat,
        );
        pkg.position.y = 0.06;
        bodyHolder.add(pkg);

        // Seal flat D-face back of TO-92 casing
        const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.14, 0.136), pkgMat);
        backPlate.position.set(0, 0.06, 0);
        bodyHolder.add(backPlate);
      } else if (comp.kind === 'switch') {
        const housing = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.09, 0.22),
          new THREE.MeshStandardMaterial({
            color: 0x0f172a,
            roughness: 0.4,
            emissive: isActive ? 0x3fe4ff : 0x000000,
            emissiveIntensity: isActive ? 0.3 : 0,
          }),
        );
        bodyHolder.add(housing);

        const slider = new THREE.Mesh(
          new THREE.BoxGeometry(0.055, 0.065, 0.08),
          new THREE.MeshStandardMaterial({
            color: comp.closed ? 0x22e56b : 0xef4444,
            roughness: 0.3,
          }),
        );
        slider.position.set(0, 0.06, comp.closed ? -0.05 : 0.05);
        bodyHolder.add(slider);
      } else {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.11, 0.18),
          new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.4 }),
        );
        bodyHolder.add(box);
      }

      compGroup.add(bodyHolder);
      compGroup.traverse((child) => {
        child.userData.pickComponentId = comp.id;
        child.userData.pickLabel = label;
      });

      this.componentsGroup.add(compGroup);
      this.componentMeshes.push(compGroup);

      // Register compact component body dome so crossing jumpers & leads clear it physically
      const bodyRadius = isThreePin ? 0.08 : comp.kind === 'switch' || comp.kind === 'capacitor' ? 0.068 : 0.052;
      const worldCenter = new THREE.Vector3(mid.x, bodyY, mid.z).add(BREADBOARD_CENTER);
      if (isThreePin && comp.pins[2]) {
        const p2 = holeLocalPos(comp.pins[2]);
        if (p2) {
          worldCenter.set(
            (p0.x + p1.x + p2.x) / 3 + BREADBOARD_CENTER.x,
            bodyY + 0.03,
            (p0.z + p1.z + p2.z) / 3 + BREADBOARD_CENTER.z,
          );
        }
      }
      const dx = Math.abs(dir.x) * 0.35 + bodyRadius;
      const dz = Math.abs(dir.z) * 0.35 + bodyRadius;
      this.compObstacles.push({
        id: `BB_COMP_${comp.id}`,
        box: new THREE.Box3(
          new THREE.Vector3(worldCenter.x - dx, BOARD_H + 0.03, worldCenter.z - dz),
          new THREE.Vector3(worldCenter.x + dx, worldCenter.y + bodyRadius + 0.02, worldCenter.z + dz),
        ),
        allowTopPass: true,
        isComponent: true,
      });
    }
  }

  dispose() {
    this.clearComponents();
    this.silkTex.dispose();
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
