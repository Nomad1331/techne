import * as THREE from 'three';
import type { JumperWire, TerminalRef } from '@techne/engine';
import { routeAllBenchWires, type ChassisObstacle, type WireTerminalPose } from './wireRouter.js';

export class WireHarness3D {
  readonly group = new THREE.Group();
  wireMeshes: THREE.Object3D[] = [];
  private lastSig = '';

  constructor() {
    this.group.name = 'BenchWireHarness';
  }

  private clearMeshes() {
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
    this.group.clear();
    this.wireMeshes = [];
  }

  sync(
    wires: JumperWire[],
    poses: Map<TerminalRef, WireTerminalPose>,
    obstacles: ChassisObstacle[],
    hoveredId: string | null,
  ) {
    // Include moving terminal coordinates (e.g. sliding PD carriage in AP-07) so wires re-route dynamically
    const sig =
      JSON.stringify(
        wires.map((w) => {
          const a = poses.get(w.from);
          const b = poses.get(w.to);
          return [
            w.id,
            w.from,
            w.to,
            w.color,
            a ? `${a.position.x.toFixed(2)},${a.position.y.toFixed(2)},${a.position.z.toFixed(2)}` : '',
            b ? `${b.position.x.toFixed(2)},${b.position.y.toFixed(2)},${b.position.z.toFixed(2)}` : '',
          ];
        }),
      ) +
      `|${obstacles.map((o) => `${o.id}:${o.box.min.x.toFixed(2)},${o.box.max.y.toFixed(2)},${o.box.max.z.toFixed(2)}`).join(';')}|${hoveredId ?? ''}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    this.clearMeshes();

    const activeEntries = wires
      .map((w) => {
        const a = poses.get(w.from);
        const b = poses.get(w.to);
        if (!a || !b) return null;
        const isSolidJumper = Boolean(a.isBreadboard && b.isBreadboard);
        return {
          w,
          a,
          b,
          isSolidJumper,
          radius: isSolidJumper ? 0.0145 : 0.021,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    const solvedCurves = routeAllBenchWires(
      activeEntries.map((e) => ({ id: e.w.id, a: e.a, b: e.b, radius: e.radius })),
      obstacles,
    );

    activeEntries.forEach(({ w, a, b, isSolidJumper, radius }, idx) => {
      const curve = solvedCurves[idx];
      const isHovered = hoveredId === w.id;
      const mat = new THREE.MeshStandardMaterial({
        color: isHovered ? 0x3fe4ff : new THREE.Color(w.color ?? '#3fe4ff'),
        roughness: isSolidJumper ? 0.34 : 0.44,
        metalness: 0.08,
        emissive: isHovered ? 0x3fe4ff : 0x000000,
        emissiveIntensity: isHovered ? 0.5 : 0,
      });

      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 68, radius, 10, false), mat);
      tube.castShadow = true;
      tube.userData.pickWireId = w.id;
      tube.userData.pickLabel = `Wire ${w.from} -> ${w.to} (Click to disconnect)`;

      const addTermination = (pose: WireTerminalPose) => {
        const dir = pose.normal.clone().normalize();
        if (!pose.isBreadboard) {
          const bootColor =
            w.color?.toLowerCase().includes('ef44') || w.color?.toLowerCase().includes('dc26')
              ? 0xb91c1c
              : 0x111827;
          const sleeve = new THREE.Mesh(
            new THREE.CylinderGeometry(0.036, 0.044, 0.14, 12),
            new THREE.MeshStandardMaterial({ color: bootColor, roughness: 0.42 }),
          );
          sleeve.position.copy(pose.position).addScaledVector(dir, 0.035);
          sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          this.group.add(sleeve);

          const strainRelief = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.034, 0.075, 10),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }),
          );
          strainRelief.position.copy(pose.position).addScaledVector(dir, 0.135);
          strainRelief.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          this.group.add(strainRelief);
        } else {
          const ferrule = new THREE.Mesh(
            new THREE.CylinderGeometry(0.016, 0.016, 0.032, 8),
            new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 }),
          );
          ferrule.position.copy(pose.position).addScaledVector(dir, 0.018);
          ferrule.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          this.group.add(ferrule);
        }
      };

      addTermination(a);
      addTermination(b);

      this.group.add(tube);
      this.wireMeshes.push(tube);
    });
  }

  dispose() {
    this.clearMeshes();
    this.lastSig = '';
  }
}
