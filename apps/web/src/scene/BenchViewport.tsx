import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import {
  CAMERA_PRESETS,
  SceneController,
  type CameraPresetId,
} from './SceneController.js';
import { useLab } from '../store/labStore.js';

const PRESET_ORDER: CameraPresetId[] = ['overview', 'breadboard', 'psu', 'optics', 'dmm'];

export function BenchViewport() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);

  const {
    activeCamera,
    setActiveCamera,
    selectedHole,
    setSelectedHole,
    hoveredId,
    resetBench,
    solved,
  } = useLab();

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const controller = new SceneController(container);
    controllerRef.current = controller;

    // Temporary bench equipment zone markers until Bricks 06-08 populate full 3D twins
    const guideGroup = new THREE.Group();
    guideGroup.name = 'BenchZonePlaceholders';

    const makeBlock = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      color: number,
    ) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.48, metalness: 0.25 }),
      );
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    // PHY 8240D footprint (-4.6, 1.35, -2.1)
    guideGroup.add(makeBlock(3.8, 2.3, 2.6, -4.6, 1.15, -2.1, 0x262c36));
    // Optical rail footprint (0.6, 1.15, -1.3)
    guideGroup.add(makeBlock(5.8, 0.28, 0.85, 0.9, 0.14, -2.2, 0x1e2530));
    // 830 Breadboard footprint (0.3, 0.25, 1.3)
    guideGroup.add(makeBlock(5.4, 0.24, 2.2, 0.3, 0.12, 1.3, 0xd8dee9));
    // DMM footprint (5.3, 0.65, 0.7)
    guideGroup.add(makeBlock(1.9, 0.52, 2.8, 5.3, 0.26, 0.7, 0xd97706));

    controller.benchRoot.add(guideGroup);

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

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
              <span>Hover: {hoveredId}</span>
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
