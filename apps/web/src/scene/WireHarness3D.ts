import * as THREE from 'three';
import type { JumperWire, TerminalRef } from '@techne/engine';
import { routeBenchWire, type ChassisObstacle, type WireTerminalPose } from './wireRouter.js';

export class WireHarness3D {
  readonly group = new THREE.Group();
  wireMeshes: THREE.Object3D[] = [];
  private lastSig = '';

  constructor() {
    this.group.name = 'BenchWireHarness';
  }

  sync(
    wires: JumperWire[],
    poses: Map<TerminalRef, WireTerminalPose>,
    obstacles: ChassisObstacle[],
    hoveredId: string | null,
  ) {
    const sig =
      JSON.stringify(wires.map((w) => [w.id, w.from, w.to, w.color])) +
      `|${obstacles.map((o) => `${o.id}:${o.box.min.x.toFixed(2)},${o.box.max.z.toFixed(2)}`).join(';')}|${hoveredId ?? ''}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    this.group.clear();
    this.wireMeshes = [];

    wires.forEach((w, idx) => {
      const a = poses.get(w.from);
      const b = poses.get(w.to);
      if (!a || !b) return;

      const curve = routeBenchWire(a, b, obstacles, idx);
      const isHovered = hoveredId === w.id;
      const mat = new THREE.MeshStandardMaterial({
        color: isHovered ? 0x3fe4ff : new THREE.Color(w.color ?? '#3fe4ff'),
        roughness: 0.42,
        metalness: 0.08,
        emissive: isHovered ? 0x3fe4ff : 0x000000,
        emissiveIntensity: isHovered ? 0.5 : 0,
      });

      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.022, 8, false), mat);
      tube.castShadow = true;
      tube.userData.pickWireId = w.id;
      tube.userData.pickLabel = `Wire ${w.from} → ${w.to} (Click to disconnect)`;

      // Metal/molded banana boot seated snugly on external terminal tip along connector normal
      if (!a.isBreadboard) {
        const dirA = a.normal.clone().normalize();
        const plugA = new THREE.Mesh(
          new THREE.CylinderGeometry(0.038, 0.042, 0.13, 12),
          new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 }),
        );
        plugA.position.copy(a.position).addScaledVector(dirA, 0.03);
        plugA.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirA);
        this.group.add(plugA);
      }
      if (!b.isBreadboard) {
        const dirB = b.normal.clone().normalize();
        const plugB = new THREE.Mesh(
          new THREE.CylinderGeometry(0.038, 0.042, 0.13, 12),
          new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 }),
        );
        plugB.position.copy(b.position).addScaledVector(dirB, 0.03);
        plugB.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirB);
        this.group.add(plugB);
      }

      this.group.add(tube);
      this.wireMeshes.push(tube);
    });
  }
}
