import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import type { TerminalRef } from '@techne/engine';
import { BreadboardBench3D } from '../benches/BreadboardBench.js';
import { OpticalBench3D, type OpticalPickAction } from '../benches/OpticalBench.js';
import { HardwareInstruments3D, cycleDmmMode, type InstrumentControlAction } from './instruments3d.js';
import {
  CAMERA_PRESETS,
  SceneController,
  type CameraPresetId,
} from './SceneController.js';
import { useLab } from '../store/labStore.js';

const PRESET_ORDER: CameraPresetId[] = ['overview', 'breadboard', 'psu', 'optics', 'dmm'];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function BenchViewport() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const instrumentsRef = useRef<HardwareInstruments3D | null>(null);
  const breadboardRef = useRef<BreadboardBench3D | null>(null);
  const opticsRef = useRef<OpticalBench3D | null>(null);

  const lab = useLab();
  const labRef = useRef(lab);
  labRef.current = lab;

  const { activeCamera, setActiveCamera, selectedHole, setSelectedHole, hoveredId, resetBench, solved } = lab;

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const controller = new SceneController(container);
    controllerRef.current = controller;

    const hw3d = new HardwareInstruments3D();
    instrumentsRef.current = hw3d;
    controller.benchRoot.add(hw3d.group);

    const opt3d = new OpticalBench3D();
    opticsRef.current = opt3d;
    controller.benchRoot.add(opt3d.group);

    const bb3d = new BreadboardBench3D();
    breadboardRef.current = bb3d;
    controller.benchRoot.add(bb3d.group);

    const mergedAnchors = new Map<TerminalRef, THREE.Object3D>([
      ...hw3d.terminalAnchors,
      ...opt3d.terminalAnchors,
    ]);

    controller.scene.updateMatrixWorld(true);
    hw3d.sync(
      labRef.current.psu,
      labRef.current.dmm,
      labRef.current.solved.ch1State,
      labRef.current.solved.ch2State,
      labRef.current.solved.dmmReading,
    );
    opt3d.sync(labRef.current.optics);
    bb3d.sync(
      labRef.current.components,
      labRef.current.wires,
      mergedAnchors,
      labRef.current.selectedHole,
      labRef.current.hoveredId,
    );

    let knobDrag: {
      ch: 'ch1' | 'ch2';
      param: 'coarseV' | 'fineV' | 'currentLimitA';
      startY: number;
      startVal: number;
    } | null = null;

    let wireDragStart: TerminalRef | null = null;
    let lastHoverLabel: string | null = null;

    const resolveTerminalAtRay = (raycaster: THREE.Raycaster): TerminalRef | null => {
      const hwHits = raycaster.intersectObjects(hw3d.interactiveObjects, true);
      if (hwHits.length > 0) {
        const act = hwHits[0].object.userData.instrumentAction as InstrumentControlAction | undefined;
        if (act?.kind === 'terminal') return act.terminal;
      }
      const optHits = raycaster.intersectObjects(opt3d.getInteractiveTargets(), true);
      if (optHits.length > 0) {
        const act = optHits[0].object.userData.opticalAction as OpticalPickAction | undefined;
        if (act?.kind === 'terminal') return act.terminal;
      }
      const bbHit = bb3d.pick(raycaster);
      if (bbHit?.kind === 'hole') return bbHit.id;
      return null;
    };

    controller.setPickHandler({
      onPointerMove: (raycaster) => {
        const hwHits = raycaster.intersectObjects(hw3d.interactiveObjects, true);
        if (hwHits.length > 0) {
          const hit = hwHits[0].object;
          const label = (hit.userData.hoverLabel as string | undefined) ?? null;
          if (label !== lastHoverLabel) {
            lastHoverLabel = label;
            labRef.current.setHoveredId(label);
          }
          const act = hit.userData.instrumentAction as InstrumentControlAction | undefined;
          return act?.kind === 'psu-knob' ? 'ns-resize' : 'pointer';
        }

        const optHits = raycaster.intersectObjects(opt3d.getInteractiveTargets(), true);
        if (optHits.length > 0) {
          const label = (optHits[0].object.userData.hoverLabel as string | undefined) ?? null;
          if (label !== lastHoverLabel) {
            lastHoverLabel = label;
            labRef.current.setHoveredId(label);
          }
          return 'pointer';
        }

        const bbHit = bb3d.pick(raycaster);
        if (bbHit) {
          const nextHover = bbHit.kind === 'component' ? bbHit.id : bbHit.kind === 'wire' ? bbHit.id : bbHit.label;
          if (nextHover !== lastHoverLabel) {
            lastHoverLabel = nextHover;
            labRef.current.setHoveredId(nextHover);
          }
          return 'pointer';
        }

        if (lastHoverLabel !== null) {
          lastHoverLabel = null;
          labRef.current.setHoveredId(null);
        }
        return null;
      },

      onPointerDown: (raycaster, _ndc, event) => {
        const curr = labRef.current;

        const hwHits = raycaster.intersectObjects(hw3d.interactiveObjects, true);
        if (hwHits.length > 0) {
          const act = hwHits[0].object.userData.instrumentAction as InstrumentControlAction | undefined;
          if (act) {
            switch (act.kind) {
              case 'psu-power':
                curr.updatePsuChannel(act.ch, { powerOn: !curr.psu[act.ch].powerOn });
                return true;
              case 'psu-display':
                curr.updatePsuChannel(act.ch, {
                  displayMode: curr.psu[act.ch].displayMode === 'VOLTS' ? 'AMPS' : 'VOLTS',
                });
                return true;
              case 'psu-ref':
                curr.updatePsuChannel(act.ch, {
                  refMode: curr.psu[act.ch].refMode === 'INT' ? 'EXT' : 'INT',
                });
                return true;
              case 'psu-fuse':
                curr.resetPsuFuse('ch1');
                curr.resetPsuFuse('ch2');
                return true;
              case 'dmm-dial':
                curr.updateDmm({ mode: cycleDmmMode(curr.dmm.mode) });
                return true;
              case 'terminal': {
                const t = act.terminal;
                if (curr.selectedHole && curr.selectedHole !== t) {
                  curr.addWire(curr.selectedHole, t, t.includes('+') ? '#ef4444' : '#3fe4ff');
                  curr.setSelectedHole(null);
                  wireDragStart = null;
                } else {
                  curr.setSelectedHole(t);
                  wireDragStart = t;
                }
                return true;
              }
              case 'psu-knob':
                knobDrag = {
                  ch: act.ch,
                  param: act.param,
                  startY: event.clientY,
                  startVal: curr.psu[act.ch][act.param],
                };
                return true;
            }
          }
        }

        const optHits = raycaster.intersectObjects(opt3d.getInteractiveTargets(), true);
        if (optHits.length > 0) {
          const act = optHits[0].object.userData.opticalAction as OpticalPickAction | undefined;
          if (act) {
            switch (act.kind) {
              case 'lamp-toggle':
                curr.updateOptics({ lampOn: !curr.optics.lampOn });
                return true;
              case 'mounted-lens-remove':
                curr.removeFilterLens();
                return true;
              case 'tray-lens-install':
                curr.installFilterLens(act.filterId);
                return true;
              case 'terminal': {
                const t = act.terminal;
                if (curr.selectedHole && curr.selectedHole !== t) {
                  curr.addWire(curr.selectedHole, t, '#f59e0b');
                  curr.setSelectedHole(null);
                  wireDragStart = null;
                } else {
                  curr.setSelectedHole(t);
                  wireDragStart = t;
                }
                return true;
              }
              case 'pd-carriage':
                return true;
            }
          }
        }

        const bbHit = bb3d.pick(raycaster);
        if (!bbHit) return false;

        if (bbHit.kind === 'wire') {
          curr.removeWire(bbHit.id);
          curr.setHoveredId(null);
          return true;
        }
        if (bbHit.kind === 'hole') {
          const t = bbHit.id;
          if (curr.selectedHole && curr.selectedHole !== t) {
            curr.addWire(curr.selectedHole, t, t.includes('-') ? '#1e293b' : '#3fe4ff');
            curr.setSelectedHole(null);
            wireDragStart = null;
          } else {
            curr.setSelectedHole(t);
            wireDragStart = t;
          }
          return true;
        }
        if (bbHit.kind === 'component') {
          curr.setHoveredId(bbHit.id);
          return true;
        }

        return false;
      },

      onPointerDrag: (raycaster, _ndc, event) => {
        if (knobDrag) {
          const dy = knobDrag.startY - event.clientY;
          const { ch, param, startVal } = knobDrag;
          let next = startVal;
          if (param === 'coarseV') {
            next = Math.round(clamp(startVal + (dy / 140) * 30, 0, 30));
          } else if (param === 'fineV') {
            next = Number((Math.round(clamp(startVal + dy / 120, 0, 1) / 0.05) * 0.05).toFixed(2));
          } else {
            next = Number(
              (Math.round(clamp(startVal + (dy / 120) * 1.45, 0.05, 1.5) / 0.05) * 0.05).toFixed(2),
            );
          }
          labRef.current.updatePsuChannel(ch, { [param]: next });
          return true;
        }

        if (wireDragStart) {
          const bbHit = bb3d.pick(raycaster);
          if (bbHit?.kind === 'hole' && bbHit.label !== lastHoverLabel) {
            lastHoverLabel = bbHit.label;
            labRef.current.setHoveredId(bbHit.label);
          }
          return true;
        }

        return false;
      },

      onPointerUp: (event) => {
        if (wireDragStart && controllerRef.current) {
          const rect = controllerRef.current.renderer.domElement.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
            -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1,
          );
          const rc = new THREE.Raycaster();
          rc.setFromCamera(ndc, controllerRef.current.camera);
          const endTerm = resolveTerminalAtRay(rc);
          if (endTerm && endTerm !== wireDragStart) {
            labRef.current.addWire(wireDragStart, endTerm, '#3fe4ff');
            labRef.current.setSelectedHole(null);
          }
        }
        knobDrag = null;
        wireDragStart = null;
      },
    });

    return () => {
      controller.setPickHandler(null);
      hw3d.dispose();
      opt3d.dispose();
      bb3d.dispose();
      instrumentsRef.current = null;
      opticsRef.current = null;
      breadboardRef.current = null;
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    opticsRef.current?.sync(lab.optics);
    controllerRef.current?.scene.updateMatrixWorld(true);
    instrumentsRef.current?.sync(
      lab.psu,
      lab.dmm,
      lab.solved.ch1State,
      lab.solved.ch2State,
      lab.solved.dmmReading,
    );
    if (instrumentsRef.current && opticsRef.current && breadboardRef.current) {
      const mergedAnchors = new Map<TerminalRef, THREE.Object3D>([
        ...instrumentsRef.current.terminalAnchors,
        ...opticsRef.current.terminalAnchors,
      ]);
      breadboardRef.current.sync(
        lab.components,
        lab.wires,
        mergedAnchors,
        lab.selectedHole,
        lab.hoveredId,
      );
    }
  }, [
    lab.psu,
    lab.dmm,
    lab.optics,
    lab.components,
    lab.wires,
    lab.selectedHole,
    lab.hoveredId,
    lab.solved.ch1State,
    lab.solved.ch2State,
    lab.solved.dmmReading,
  ]);

  useEffect(() => {
    controllerRef.current?.focusPreset(activeCamera);
  }, [activeCamera]);

  const dmmLabel = solved.dmmReading
    ? solved.dmmReading.fuseBlown
      ? 'FUSE BLOWN'
      : `${solved.dmmReading.value.toFixed(2)} ${solved.dmmReading.unit}`
    : '---';

  return (
    <section className="viewport-pane" aria-label="3D Hardware Bench">
      <div ref={hostRef} className="viewport-canvas-host" data-testid="bench-canvas-host" />

      <div className="viewport-hud-top">
        <div className="camera-bar" role="toolbar" aria-label="Camera Presets">
          {PRESET_ORDER.map((presetId) => (
            <button
              key={presetId}
              type="button"
              className={`cam-btn ${activeCamera === presetId ? 'active' : ''}`}
              data-testid={`cam-${presetId}`}
              onClick={() => setActiveCamera(presetId)}
            >
              {CAMERA_PRESETS[presetId].label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="viewport-hint mono" data-testid="viewport-hint">
            {selectedHole ? (
              <span>
                Origin: <strong>{selectedHole}</strong>{' '}
                <button
                  type="button"
                  onClick={() => setSelectedHole(null)}
                  style={{
                    background: 'none',
                    border: 0,
                    color: 'var(--trace)',
                    cursor: 'pointer',
                    padding: '0 4px',
                    fontFamily: 'var(--mono)',
                  }}
                >
                  [esc]
                </button>
              </span>
            ) : hoveredId ? (
              <span>{hoveredId}</span>
            ) : (
              <span>Orbit · Click lenses/knobs · DMM: {dmmLabel}</span>
            )}
          </div>

          <button
            type="button"
            className="btn"
            onClick={resetBench}
            title="Reset instrument state and wires"
            data-testid="reset-bench-btn"
          >
            <RotateCcw size={13} />
            Reset
          </button>
        </div>
      </div>
    </section>
  );
}
