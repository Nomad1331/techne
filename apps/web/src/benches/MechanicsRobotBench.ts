import * as THREE from 'three';
import {
  evaluateVectorAlgorithmParity,
  solveForwardKinematics,
  solveInverseKinematics,
  type DHRowInput,
} from '@techne/engine';
import type { MechCodeVectorConfig, MechRobotConfig } from '../data/experiments.js';

interface LinkRenderSlot {
  dMesh: THREE.Mesh;
  aMesh: THREE.Mesh;
}

interface JointRenderSlot {
  revoluteBarrel: THREE.Mesh;
  prismaticBox: THREE.Mesh;
  triadGroup: THREE.Group;
}

interface VectorArrowSlot {
  shaft: THREE.Mesh;
  head: THREE.Mesh;
}

function orientCylinder(mesh: THREE.Mesh, pA: THREE.Vector3, pB: THREE.Vector3) {
  const diff = pB.clone().sub(pA);
  const len = diff.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.copy(pA).addScaledVector(diff, 0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
}

function createArrowSlot(color: number, radius = 0.03, headScale = 1): VectorArrowSlot {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.45 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 12), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.4 * headScale, 0.14 * headScale, 14), mat);
  shaft.visible = false;
  head.visible = false;
  return { shaft, head };
}

/**
 * Brick 18 Capstone 3D Apparatus:
 * - mech_robot_dh (AMRD-10 RoboAnalyzer-style articulated D-H robot arm, RGB frame triads, prismatic/revolute joints, trajectory trace)
 * - mech_code_vector (AMRD-11 Interactive Algorithm Coplanar Force & Resultant Visualizer)
 */
export class MechanicsRobotBench {
  readonly robotGroup = new THREE.Group();
  readonly codeVectorGroup = new THREE.Group();

  // Standard D-H right-handed frame mount (Z_dh vertical UP = Y_three; +X_dh right; +Y_dh = -Z_three)
  private readonly dhMount = new THREE.Group();
  private readonly robotScale = 2.6;
  private readonly reachRing: THREE.LineLoop;
  private readonly jointSlots: JointRenderSlot[] = [];
  private readonly linkSlots: LinkRenderSlot[] = [];
  private readonly gripperGroup = new THREE.Group();
  private readonly ikTargetMarker: THREE.Mesh;
  private readonly ikTargetMat: THREE.MeshStandardMaterial;
  private readonly traceGeom: THREE.BufferGeometry;
  private readonly tracePositions: Float32Array;
  private readonly traceLine: THREE.Line;
  private tracePointCount = 0;
  private readonly robotCanvas: HTMLCanvasElement;
  private readonly robotTex: THREE.CanvasTexture;

  // Animation interpolation state (previous/home pose -> current D-H rows)
  private startRows: DHRowInput[] = [];
  private activeRows: DHRowInput[] = [];
  private lastRenderedRows: DHRowInput[] = [];
  private cachedPresetId: string = 'articulated_3r';
  private cachedIkReachable = true;
  private animProgress = 1;
  private lastAnimSeq = 0;
  private showFrames = true;
  private showTrace = true;

  // AMRD-11 Code Vector 3D arrows
  private readonly vecForceSlots: VectorArrowSlot[] = [];
  private readonly vecEngineArrow: VectorArrowSlot;
  private readonly vecCodeArrow: VectorArrowSlot;
  private readonly vecCodeMat: THREE.MeshStandardMaterial;
  private readonly vecCanvas: HTMLCanvasElement;
  private readonly vecTex: THREE.CanvasTexture;

  constructor() {
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.5 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.78 });
    const orangeLinkMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.55 });
    const goldOffsetMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.78 });
    const revMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.68 });
    const prisMat = new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.3, metalness: 0.65 });

    // ── 1. AMRD-10 D-H Articulated Robot Arm Workspace ───────────────────
    this.robotGroup.visible = false;
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 0.12, 32), ironMat);
    basePlinth.position.set(0, 0.07, 0);
    const baseRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.15, 24), steelMat);
    baseRiser.position.set(0, 0.205, 0);
    this.robotGroup.add(basePlinth, baseRiser);

    this.dhMount.position.set(0, 0.28, 0);
    this.dhMount.rotation.x = -Math.PI / 2; // Z_dh -> +Y_three, Y_dh -> -Z_three
    this.robotGroup.add(this.dhMount);

    // Horizontal circular reach ring
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) {
      const th = (i / 64) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(th), Math.sin(th), 0));
    }
    this.reachRing = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color: 0x334155 }),
    );
    this.dhMount.add(this.reachRing);

    const makeTriad = () => {
      const g = new THREE.Group();
      const len = 0.28;
      const makeAxis = (col: number, dir: THREE.Vector3) => {
        const ax = new THREE.Mesh(
          new THREE.CylinderGeometry(0.011, 0.011, len, 8),
          new THREE.MeshBasicMaterial({ color: col }),
        );
        ax.position.copy(dir).multiplyScalar(len * 0.5);
        ax.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.025, 0.065, 8),
          new THREE.MeshBasicMaterial({ color: col }),
        );
        cone.position.copy(dir).multiplyScalar(len + 0.02);
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const container = new THREE.Group();
        container.add(ax, cone);
        return container;
      };
      g.add(
        makeAxis(0xef4444, new THREE.Vector3(1, 0, 0)), // X = Red
        makeAxis(0x22e56b, new THREE.Vector3(0, 1, 0)), // Y = Green
        makeAxis(0x38bdf8, new THREE.Vector3(0, 0, 1)), // Z = Blue
      );
      return g;
    };

    for (let i = 0; i <= 6; i++) {
      const revoluteBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.24, 20), revMat);
      const prismaticBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.2), prisMat);
      const triadGroup = makeTriad();
      revoluteBarrel.visible = false;
      prismaticBox.visible = false;
      triadGroup.visible = false;
      this.dhMount.add(revoluteBarrel, prismaticBox, triadGroup);
      this.jointSlots.push({ revoluteBarrel, prismaticBox, triadGroup });

      if (i < 6) {
        const dMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1, 14), goldOffsetMat);
        const aMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 14), orangeLinkMat);
        dMesh.visible = false;
        aMesh.visible = false;
        this.dhMount.add(dMesh, aMesh);
        this.linkSlots.push({ dMesh, aMesh });
      }
    }

    // End-effector gripper
    const wristPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16), steelMat);
    wristPlate.rotation.x = Math.PI / 2;
    const jawL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.04, 0.14), steelMat);
    jawL.position.set(-0.06, 0, 0.08);
    const jawR = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.04, 0.14), steelMat);
    jawR.position.set(0.06, 0, 0.08);
    this.gripperGroup.add(wristPlate, jawL, jawR);
    this.dhMount.add(this.gripperGroup);

    // IK Target ghost sphere inside DH coords
    this.ikTargetMat = new THREE.MeshStandardMaterial({
      color: 0x3fe4ff,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.72,
    });
    this.ikTargetMarker = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), this.ikTargetMat);
    this.dhMount.add(this.ikTargetMarker);

    // End-effector animated trace line (pre-allocated 260-pt buffer prevents 120Hz truncation)
    const maxTracePts = 260;
    this.tracePositions = new Float32Array(maxTracePts * 3);
    this.traceGeom = new THREE.BufferGeometry();
    this.traceGeom.setAttribute('position', new THREE.BufferAttribute(this.tracePositions, 3));
    this.traceGeom.setDrawRange(0, 0);
    this.traceLine = new THREE.Line(
      this.traceGeom,
      new THREE.LineBasicMaterial({ color: 0x22e56b }),
    );
    this.traceLine.frustumCulled = false;
    this.dhMount.add(this.traceLine);

    this.robotCanvas = document.createElement('canvas');
    this.robotCanvas.width = 520;
    this.robotCanvas.height = 148;
    this.robotTex = new THREE.CanvasTexture(this.robotCanvas);
    this.robotTex.colorSpace = THREE.SRGBColorSpace;
    const robotScreenPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 0.08), steelMat);
    robotScreenPost.position.set(0, 1.05, -1.6);
    const robotScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 0.66),
      new THREE.MeshBasicMaterial({ map: this.robotTex }),
    );
    robotScreen.position.set(0, 2.22, -1.55);
    this.robotGroup.add(robotScreenPost, robotScreen);

    // ── 2. AMRD-11 Code-Driven Coplanar Vector Table ────────────────────
    this.codeVectorGroup.visible = false;
    const vecBase = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.12, 2.8), ironMat);
    vecBase.position.set(0, 0.07, 0);

    // Engraved 360-deg polar compass & +X / +Y reference axes atop table
    const pGrid = document.createElement('canvas');
    pGrid.width = 1024;
    pGrid.height = 720;
    const pgCtx = pGrid.getContext('2d')!;
    pgCtx.fillStyle = '#0d1520';
    pgCtx.fillRect(0, 0, 1024, 720);
    const pcx = 512;
    const pcy = 360;
    pgCtx.strokeStyle = 'rgba(56,189,248,0.22)';
    pgCtx.lineWidth = 2;
    for (const rr of [100, 200, 300]) {
      pgCtx.beginPath(); pgCtx.arc(pcx, pcy, rr, 0, Math.PI * 2); pgCtx.stroke();
    }
    for (let deg = 0; deg < 360; deg += 30) {
      const r = (deg * Math.PI) / 180;
      pgCtx.strokeStyle = deg % 90 === 0 ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.2)';
      pgCtx.beginPath(); pgCtx.moveTo(pcx, pcy); pgCtx.lineTo(pcx + Math.cos(r) * 320, pcy - Math.sin(r) * 320); pgCtx.stroke();
      pgCtx.fillStyle = '#94a3b8';
      pgCtx.font = 'bold 20px "IBM Plex Mono", monospace';
      pgCtx.textAlign = 'center';
      pgCtx.textBaseline = 'middle';
      pgCtx.fillText(`${deg}°`, pcx + Math.cos(r) * 338, pcy - Math.sin(r) * 320);
    }
    pgCtx.fillStyle = '#38bdf8';
    pgCtx.font = 'bold 22px "IBM Plex Mono", monospace';
    pgCtx.fillText('+X', pcx + 380, pcy - 18);
    pgCtx.fillText('+Y', pcx + 28, pcy - 338);
    const pGridTex = new THREE.CanvasTexture(pGrid);
    pGridTex.colorSpace = THREE.SRGBColorSpace;
    const vecPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(3.85, 2.7),
      new THREE.MeshBasicMaterial({ map: pGridTex }),
    );
    vecPlate.rotation.x = -Math.PI / 2;
    vecPlate.position.set(0, 0.132, 0);

    const vecOriginPin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.25, 16), goldOffsetMat);
    vecOriginPin.position.set(0, 0.22, 0);
    this.codeVectorGroup.add(vecBase, vecPlate, vecOriginPin);

    const palette = [0x38bdf8, 0xf59e0b, 0xc084fc, 0xf43f5e, 0xfacc15, 0x94a3b8];
    for (let i = 0; i < 6; i++) {
      const slot = createArrowSlot(palette[i]);
      this.codeVectorGroup.add(slot.shaft, slot.head);
      this.vecForceSlots.push(slot);
    }
    this.vecEngineArrow = createArrowSlot(0x22e56b, 0.042, 1.25);
    this.vecCodeArrow = createArrowSlot(0x3fe4ff, 0.025, 1.0);
    this.vecCodeMat = this.vecCodeArrow.shaft.material as THREE.MeshStandardMaterial;
    this.codeVectorGroup.add(
      this.vecEngineArrow.shaft,
      this.vecEngineArrow.head,
      this.vecCodeArrow.shaft,
      this.vecCodeArrow.head,
    );

    this.vecCanvas = document.createElement('canvas');
    this.vecCanvas.width = 560;
    this.vecCanvas.height = 148;
    this.vecTex = new THREE.CanvasTexture(this.vecCanvas);
    this.vecTex.colorSpace = THREE.SRGBColorSpace;
    const vecBoardPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.55, 0.08), steelMat);
    vecBoardPost.position.set(0, 0.88, -1.2);
    const vecBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.45, 0.66),
      new THREE.MeshBasicMaterial({ map: this.vecTex }),
    );
    vecBoard.position.set(0, 1.65, -1.15);
    this.codeVectorGroup.add(vecBoardPost, vecBoard);
  }

  private renderRobotPose(rows: DHRowInput[], showFrames: boolean) {
    const fk = solveForwardKinematics(rows);
    if (!fk.valid) return;

    // True horizontal XY workspace reach excludes vertical |dM| offsets (only counts aM + horizontal dM axes!)
    const xySpan = Math.max(
      0.2,
      rows.reduce((acc, r, i) => {
        const f = fk.frames[i];
        const radialFactor = f ? Math.hypot(f.zAxis[0], f.zAxis[1]) : 0;
        const radialDM = radialFactor > 0.25
          ? (r.jointType === 'P' ? Math.max(Math.abs(r.dM), Math.abs(r.maxVar ?? r.dM)) : Math.abs(r.dM))
          : 0;
        return acc + Math.abs(r.aM) + radialDM;
      }, 0),
    );
    this.reachRing.scale.set(xySpan * this.robotScale, xySpan * this.robotScale, 1);

    const upY = new THREE.Vector3(0, 1, 0);
    const n = rows.length;

    for (let i = 0; i < this.jointSlots.length; i++) {
      const slot = this.jointSlots[i];
      const f = fk.frames[i];
      const isActive = Boolean(f) && i <= n;
      slot.triadGroup.visible = isActive && showFrames;
      slot.revoluteBarrel.visible = isActive && i < n && rows[i].jointType === 'R';
      slot.prismaticBox.visible = isActive && i < n && rows[i].jointType === 'P';

      if (!isActive || !f) continue;
      const p = new THREE.Vector3(f.origin[0], f.origin[1], f.origin[2]).multiplyScalar(this.robotScale);
      const zAxis = new THREE.Vector3(...f.zAxis).normalize();
      const qAlignZ = new THREE.Quaternion().setFromUnitVectors(upY, zAxis);

      slot.revoluteBarrel.position.copy(p);
      slot.revoluteBarrel.quaternion.copy(qAlignZ);
      slot.prismaticBox.position.copy(p);
      slot.prismaticBox.quaternion.copy(qAlignZ);

      // Basis triad rotation matrix from frame X, Y, Z columns
      const mRot = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(...f.xAxis).normalize(),
        new THREE.Vector3(...f.yAxis).normalize(),
        zAxis,
      );
      slot.triadGroup.position.copy(p);
      slot.triadGroup.quaternion.setFromRotationMatrix(mRot);
    }

    // Orthogonal D-H link decomposition: p_i -> elbow(p_i + d_i*z_i) -> p_{i+1}
    for (let i = 0; i < this.linkSlots.length; i++) {
      const l = this.linkSlots[i];
      if (i >= n) {
        l.dMesh.visible = false;
        l.aMesh.visible = false;
        continue;
      }
      const f0 = fk.frames[i];
      const f1 = fk.frames[i + 1];
      const p0 = new THREE.Vector3(...f0.origin).multiplyScalar(this.robotScale);
      const p1 = new THREE.Vector3(...f1.origin).multiplyScalar(this.robotScale);
      const z0 = new THREE.Vector3(...f0.zAxis).normalize();
      const pElbow = p0.clone().addScaledVector(z0, rows[i].dM * this.robotScale);
      orientCylinder(l.dMesh, p0, pElbow);
      orientCylinder(l.aMesh, pElbow, p1);
    }

    const endF = fk.frames[n];
    if (endF) {
      this.gripperGroup.visible = true;
      this.gripperGroup.position.set(
        endF.origin[0] * this.robotScale,
        endF.origin[1] * this.robotScale,
        endF.origin[2] * this.robotScale,
      );
      const mEnd = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(...endF.xAxis).normalize(),
        new THREE.Vector3(...endF.yAxis).normalize(),
        new THREE.Vector3(...endF.zAxis).normalize(),
      );
      this.gripperGroup.quaternion.setFromRotationMatrix(mEnd);
    } else {
      this.gripperGroup.visible = false;
    }

    return fk;
  }

  private drawRobotScreen(
    rowsLen: number,
    presetId: string,
    fk: ReturnType<typeof solveForwardKinematics> | undefined,
    reachable: boolean,
  ) {
    const ctx = this.robotCanvas.getContext('2d')!;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, 520, 148);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 514, 142);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.fillText(`D-H MANIPULATOR (${rowsLen}-DOF · ${presetId})`, 14, 30, 492);
    ctx.fillStyle = fk?.withinLimits ? '#22e56b' : '#ef4444';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    const ee = fk?.endEffectorPos ?? [0, 0, 0];
    ctx.fillText(`EE = [${ee[0].toFixed(3)}, ${ee[1].toFixed(3)}, ${ee[2].toFixed(3)}] m`, 14, 74, 492);
    ctx.fillStyle = reachable ? '#3fe4ff' : '#f59e0b';
    ctx.font = '600 15px "IBM Plex Mono", monospace';
    ctx.fillText(
      `RPY=[${(fk?.endEffectorRpyDeg[0] ?? 0).toFixed(0)}°, ${(fk?.endEffectorRpyDeg[1] ?? 0).toFixed(0)}°, ${(fk?.endEffectorRpyDeg[2] ?? 0).toFixed(0)}°] · IK ${reachable ? 'REACHABLE' : 'OUT OF REACH'}`,
      14,
      118,
      492,
    );
    this.robotTex.needsUpdate = true;
  }

  syncRobot(cfg: MechRobotConfig) {
    const prevRows = this.activeRows;
    this.activeRows = cfg.rows.map((r) => ({ ...r }));
    this.cachedPresetId = cfg.presetId;
    this.showFrames = cfg.showFrames;
    this.showTrace = cfg.showTrace;

    const sameStructure =
      prevRows.length === cfg.rows.length &&
      prevRows.every((r, idx) => r.jointType === cfg.rows[idx].jointType);
    const samePose =
      sameStructure &&
      this.lastRenderedRows.length === cfg.rows.length &&
      this.lastRenderedRows.every(
        (r, idx) =>
          Math.abs(r.thetaDeg - cfg.rows[idx].thetaDeg) < 1e-4 &&
          Math.abs(r.dM - cfg.rows[idx].dM) < 1e-4,
      );

    if (cfg.animSeq !== this.lastAnimSeq) {
      this.lastAnimSeq = cfg.animSeq;
      // When Animate FK is pressed with unchanged target pose, sweep from home -> target; on IK/preset switch, interpolate cleanly from prior pose
      this.startRows = sameStructure && !samePose && this.lastRenderedRows.length === cfg.rows.length
        ? this.lastRenderedRows.map((r) => ({ ...r }))
        : cfg.rows.map((r) => {
            const lo = r.minVar ?? (r.jointType === 'R' ? -180 : 0);
            const hi = r.maxVar ?? (r.jointType === 'R' ? 180 : 0.6);
            const clampHome = (v: number) => Math.max(lo, Math.min(hi, v));
            return {
              ...r,
              thetaDeg: r.jointType === 'R' ? clampHome(0) : r.thetaDeg,
              dM: r.jointType === 'P' ? clampHome(0) : r.dM,
            };
          });
      this.animProgress = 0;
      this.tracePointCount = 0;
      this.traceGeom.setDrawRange(0, 0);
    } else if (!sameStructure) {
      this.animProgress = 1;
      this.tracePointCount = 0;
      this.traceGeom.setDrawRange(0, 0);
    }

    const poseToShow = this.animProgress < 1 && this.startRows.length === cfg.rows.length ? this.startRows : cfg.rows;
    const fk = this.renderRobotPose(poseToShow, cfg.showFrames);
    if (fk) this.lastRenderedRows = poseToShow.map((r) => ({ ...r }));
    this.traceLine.visible = cfg.showTrace && this.tracePointCount > 1;

    // Evaluate IK reachability
    const ik = solveInverseKinematics(cfg.rows, {
      position: [cfg.ikTarget.x, cfg.ikTarget.y, cfg.ikTarget.z],
      rpyDeg: cfg.ikTarget.useOrientation
        ? [cfg.ikTarget.rollDeg, cfg.ikTarget.pitchDeg, cfg.ikTarget.yawDeg]
        : undefined,
    });
    this.cachedIkReachable = ik.reachable;
    this.ikTargetMarker.position.set(
      cfg.ikTarget.x * this.robotScale,
      cfg.ikTarget.y * this.robotScale,
      cfg.ikTarget.z * this.robotScale,
    );
    this.ikTargetMat.color.setHex(ik.reachable ? 0x3fe4ff : 0xef4444);
    this.ikTargetMat.emissive.setHex(ik.reachable ? 0x0ea5e9 : 0xdc2626);
    this.drawRobotScreen(cfg.rows.length, cfg.presetId, fk, ik.reachable);
  }

  syncCodeVector(cfg: MechCodeVectorConfig) {
    const pv = evaluateVectorAlgorithmParity(cfg.forces, cfg);

    const userVisR = pv.codeOk ? Math.min(pv.userResultantN, Math.max(25, pv.engineResultantN * 2.5)) : 0;
    const maxF = Math.max(12, pv.engineResultantN, userVisR, ...cfg.forces.map((f) => f.magnitudeN));
    const scale = 1.28 / maxF;
    const base = new THREE.Vector3(0, 0.25, 0);

    for (let i = 0; i < this.vecForceSlots.length; i++) {
      const slot = this.vecForceSlots[i];
      const f = cfg.forces[i];
      if (!f || f.magnitudeN <= 1e-4) {
        slot.shaft.visible = false;
        slot.head.visible = false;
        continue;
      }
      const rad = (f.angleDeg * Math.PI) / 180;
      const tip = new THREE.Vector3(Math.cos(rad) * f.magnitudeN * scale, 0.25, -Math.sin(rad) * f.magnitudeN * scale);
      orientCylinder(slot.shaft, base, tip);
      slot.head.visible = f.magnitudeN > 0.2;
      slot.head.position.copy(tip);
      slot.head.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        tip.clone().sub(base).normalize(),
      );
    }

    const placeResultant = (slot: VectorArrowSlot, fx: number, fy: number, yOff: number) => {
      const mag = Math.hypot(fx, fy);
      if (mag < 0.05) {
        slot.shaft.visible = false;
        slot.head.visible = false;
        return;
      }
      const clampScale = mag > maxF ? (maxF / mag) * scale : scale;
      const b = new THREE.Vector3(0, yOff, 0);
      const t = new THREE.Vector3(fx * clampScale, yOff, -fy * clampScale);
      orientCylinder(slot.shaft, b, t);
      slot.head.visible = true;
      slot.head.position.copy(t);
      slot.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t.clone().sub(b).normalize());
    };

    placeResultant(this.vecEngineArrow, pv.engineFxN, pv.engineFyN, 0.28);
    this.vecCodeMat.color.setHex(pv.matched ? 0x3fe4ff : 0xef4444);
    if (pv.codeOk) {
      placeResultant(
        this.vecCodeArrow,
        pv.userResultantN * Math.cos((pv.userAngleDeg * Math.PI) / 180),
        pv.userResultantN * Math.sin((pv.userAngleDeg * Math.PI) / 180),
        0.34,
      );
    } else {
      this.vecCodeArrow.shaft.visible = false;
      this.vecCodeArrow.head.visible = false;
    }

    const ctx = this.vecCanvas.getContext('2d')!;
    ctx.fillStyle = '#071018';
    ctx.fillRect(0, 0, 560, 148);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 554, 142);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 17px "IBM Plex Mono", monospace';
    ctx.fillText('ALGORITHM PARITY: ENGINE VS USER CODE', 14, 30, 532);
    ctx.fillStyle = pv.matched ? '#22e56b' : '#ef4444';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.fillText(
      pv.matched
        ? `MATCH · R=${pv.engineResultantN.toFixed(2)}N @ ${pv.engineAngleDeg.toFixed(1)}°`
        : pv.codeOk
          ? `MISMATCH · Code ${pv.userResultantN.toFixed(1)}N@${pv.userAngleDeg.toFixed(1)}°`
          : 'SYNTAX / DOMAIN ERROR',
      14,
      74,
      532,
    );
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 16px "IBM Plex Mono", monospace';
    ctx.fillText(`True R=${pv.engineResultantN.toFixed(2)}N@${pv.engineAngleDeg.toFixed(1)}° · ΣFx=${pv.engineFxN.toFixed(1)} ΣFy=${pv.engineFyN.toFixed(1)}`, 14, 118, 532);
    this.vecTex.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.robotGroup.visible || this.animProgress >= 1 || this.activeRows.length === 0) {
      return;
    }
    this.animProgress = Math.min(1, this.animProgress + dt * 0.75);
    const interpRows = this.activeRows.map((r, i) => {
      const s = this.startRows[i] ?? r;
      const lo = r.minVar ?? (r.jointType === 'R' ? -180 : 0);
      const hi = r.maxVar ?? (r.jointType === 'R' ? 180 : 0.6);
      const clampVar = (v: number) => Math.max(lo, Math.min(hi, v));
      return {
        ...r,
        thetaDeg: r.jointType === 'R' ? clampVar(s.thetaDeg + (r.thetaDeg - s.thetaDeg) * this.animProgress) : r.thetaDeg,
        dM: r.jointType === 'P' ? clampVar(s.dM + (r.dM - s.dM) * this.animProgress) : r.dM,
      };
    });
    const fk = this.renderRobotPose(interpRows, this.showFrames);
    if (fk) {
      this.lastRenderedRows = interpRows;
      this.drawRobotScreen(this.activeRows.length, this.cachedPresetId, fk, this.cachedIkReachable);
      if (this.showTrace && this.tracePointCount < 260) {
        const px = fk.endEffectorPos[0] * this.robotScale;
        const py = fk.endEffectorPos[1] * this.robotScale;
        const pz = fk.endEffectorPos[2] * this.robotScale;
        const prevIdx = (this.tracePointCount - 1) * 3;
        const movedEnough =
          this.tracePointCount === 0 ||
          this.animProgress >= 1 ||
          Math.hypot(px - this.tracePositions[prevIdx], py - this.tracePositions[prevIdx + 1], pz - this.tracePositions[prevIdx + 2]) > 0.015;
        if (movedEnough) {
          const idx = this.tracePointCount * 3;
          this.tracePositions[idx] = px;
          this.tracePositions[idx + 1] = py;
          this.tracePositions[idx + 2] = pz;
          this.tracePointCount++;
          const attr = this.traceGeom.getAttribute('position') as THREE.BufferAttribute;
          attr.needsUpdate = true;
          this.traceGeom.setDrawRange(0, this.tracePointCount);
          this.traceGeom.computeBoundingSphere();
          this.traceLine.visible = this.tracePointCount > 1;
        }
      }
    }
  }
}
