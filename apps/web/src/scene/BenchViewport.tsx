import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import type { TerminalRef } from '@techne/engine';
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

    // Remaining structural silhouettes until Bricks 07-08 populate 3D Breadboard & Optical Rail
    const stageStubs = new THREE.Group();
    stageStubs.name = 'BenchStageStubs';
    const mkStub = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 }),
      );
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    stageStubs.add(mkStub(5.8, 0.28, 0.85, 0.9, 0.14, -2.2, 0x1e2530));
    stageStubs.add(mkStub(5.4, 0.24, 2.2, 0.3, 0.12, 1.3, 0xd8dee9));
    controller.benchRoot.add(stageStubs);

    // Initial hardware sync
    hw3d.sync(
      labRef.current.psu,
      labRef.current.dmm,
      labRef.current.solved.ch1State,
      labRef.current.solved.ch2State,
      labRef.current.solved.dmmReading,
    );

    let knobDrag: {
      ch: 'ch1' | 'ch2';
      param: 'coarseV' | 'fineV' | 'currentLimitA';
      startY: number;
      startVal: number;
    } | null = null;

    controller.setPickHandler({
      onPointerMove: (raycaster) => {
        const hits = raycaster.intersectObjects(hw3d.interactiveObjects, true);
        if (!hits.length) {
          if (labRef.current.hoveredId !== null) labRef.current.setHoveredId(null);
          return null;
        }
        const hit = hits[0].object;
        const label = (hit.userData.hoverLabel as string | undefined) ?? null;
        if (labRef.current.hoveredId !== label) labRef.current.setHoveredId(label);
        const act = hit.userData.instrumentAction as InstrumentControlAction | undefined;
        return act?.kind === 'psu-knob' ? 'ns-resize' : 'pointer';
      },

      onPointerDown: (raycaster, _ndc, event) => {
        const hits = raycaster.intersectObjects(hw3d.interactiveObjects, true);
        if (!hits.length) return false;
        const act = hits[0].object.userData.instrumentAction as InstrumentControlAction | undefined;
        if (!act) return false;

        const curr = labRef.current;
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
            const t: TerminalRef = act.terminal;
            if (!curr.selectedHole) {
              curr.setSelectedHole(t);
            } else if (curr.selectedHole === t) {
              curr.setSelectedHole(null);
            } else {
              curr.addWire(curr.selectedHole, t, t.includes('+') ? '#ef4444' : '#3fe4ff');
              curr.setSelectedHole(null);
            }
            return true;
          }
          case 'psu-knob': {
            knobDrag = {
              ch: act.ch,
              param: act.param,
              startY: event.clientY,
              startVal: curr.psu[act.ch][act.param],
            };
            return true;
          }
        }
      },

      onPointerDrag: (_raycaster, _ndc, event) => {
        if (!knobDrag) return false;
        const dy = knobDrag.startY - event.clientY;
        const { ch, param, startVal } = knobDrag;
        let next = startVal;
        if (param === 'coarseV') {
          next = Math.round(clamp(startVal + (dy / 140) * 30, 0, 30));
        } else if (param === 'fineV') {
          const step = 0.05;
          next = Number((Math.round(clamp(startVal + (dy / 120), 0, 1) / step) * step).toFixed(2));
        } else {
          const step = 0.05;
          next = Number(
            (Math.round(clamp(startVal + (dy / 120) * 1.45, 0.05, 1.5) / step) * step).toFixed(2),
          );
        }
        labRef.current.updatePsuChannel(ch, { [param]: next });
        return true;
      },

      onPointerUp: () => {
        knobDrag = null;
      },
    });

    return () => {
      controller.setPickHandler(null);
      hw3d.dispose();
      instrumentsRef.current = null;
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    instrumentsRef.current?.sync(
      lab.psu,
      lab.dmm,
      lab.solved.ch1State,
      lab.solved.ch2State,
      lab.solved.dmmReading,
    );
  }, [lab.psu, lab.dmm, lab.solved.ch1State, lab.solved.ch2State, lab.solved.dmmReading]);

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
              <span>Drag: Orbit · R-Drag: Pan · DMM: {dmmLabel}</span>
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
