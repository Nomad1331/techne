import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import type { TerminalRef } from '@techne/engine';
import { ACPowerBench3D, type AcBenchPickAction } from '../benches/ACPowerBench.js';
import { BreadboardBench3D } from '../benches/BreadboardBench.js';
import { MachinesBench3D, type MachinesPickAction } from '../benches/MachinesBench.js';
import { OpticsLabBench3D, type Optics2PickAction } from '../benches/OpticsBench2.js';
import { ElectronScopeBench3D, type ElectronScopePickAction } from '../benches/ElectronScopeBench.js';
import { MechanicsBench3D, type MechPickAction } from '../benches/MechanicsBench.js';
import { SensorLabBench3D, type SensorPickAction } from '../benches/SensorBench.js';
import { OpticalBench3D, type OpticalPickAction } from '../benches/OpticalBench.js';
import { HardwareInstruments3D, cycleDmmMode, type InstrumentControlAction } from './instruments3d.js';
import {
  CAMERA_PRESETS,
  SceneController,
  type CameraPresetId,
} from './SceneController.js';
import { WireHarness3D } from './WireHarness3D.js';
import type { ChassisObstacle, WireTerminalPose } from './wireRouter.js';
import { ComponentFab } from '../lab/ComponentFab.js';
import { useLab } from '../store/labStore.js';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function BenchViewport() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const instrumentsRef = useRef<HardwareInstruments3D | null>(null);
  const breadboardRef = useRef<BreadboardBench3D | null>(null);
  const opticsRef = useRef<OpticalBench3D | null>(null);
  const acBenchRef = useRef<ACPowerBench3D | null>(null);
  const machinesRef = useRef<MachinesBench3D | null>(null);
  const optics2Ref = useRef<OpticsLabBench3D | null>(null);
  const sensorsRef = useRef<SensorLabBench3D | null>(null);
  const emRef = useRef<ElectronScopeBench3D | null>(null);
  const mechRef = useRef<MechanicsBench3D | null>(null);
  const harnessRef = useRef<WireHarness3D | null>(null);

  const lab = useLab();
  const labRef = useRef(lab);
  labRef.current = lab;

  const {
    spec,
    activeCamera,
    setActiveCamera,
    selectedHole,
    setSelectedHole,
    placingPart,
    startPlacingPart,
    hoveredId,
    resetBench,
    solved,
  } = lab;

  const presetOrder: CameraPresetId[] =
    spec.benchType === 'optics'
      ? ['overview', 'optics', 'psu', 'dmm']
      : spec.benchType === 'breadboard'
        ? ['overview', 'breadboard', 'psu', 'dmm']
        : spec.benchType === 'optics_microscope' ||
            spec.benchType === 'optics_laser' ||
            spec.benchType === 'optics_planck' ||
            spec.benchType === 'sensor_pt100' ||
            spec.benchType === 'sensor_hall' ||
            spec.benchType === 'sensor_ultrasonic' ||
            spec.benchType === 'em_sem' ||
            spec.benchType === 'em_tem'
          ? ['overview']
          : spec.benchType === 'mech_force_table'
            ? ['mech_top', 'mech_rig', 'overview']
            : spec.benchType.startsWith('mech_')
              ? ['mech_rig', 'overview']
              : ['overview', 'ac_bench'];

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

    const ac3d = new ACPowerBench3D();
    acBenchRef.current = ac3d;
    controller.benchRoot.add(ac3d.group);

    const machines3d = new MachinesBench3D();
    machinesRef.current = machines3d;
    controller.benchRoot.add(machines3d.group);

    const optics2_3d = new OpticsLabBench3D();
    optics2Ref.current = optics2_3d;
    controller.benchRoot.add(optics2_3d.group);

    const sensors3d = new SensorLabBench3D();
    sensorsRef.current = sensors3d;
    controller.benchRoot.add(sensors3d.group);

    const em3d = new ElectronScopeBench3D();
    emRef.current = em3d;
    controller.benchRoot.add(em3d.group);

    const mech3d = new MechanicsBench3D();
    mechRef.current = mech3d;
    controller.benchRoot.add(mech3d.group);

    const harness = new WireHarness3D();
    harnessRef.current = harness;
    controller.benchRoot.add(harness.group);

    const syncSceneNow = () => {
      const curr = labRef.current;
      const bType = curr.spec.benchType;
      const isOptics = bType === 'optics';
      const isBreadboard = bType === 'breadboard';
      opt3d.group.visible = isOptics;
      bb3d.group.visible = isBreadboard;
      ac3d.setBenchMode(bType);
      machines3d.setBenchMode(bType);
      optics2_3d.setBenchMode(bType);
      sensors3d.setBenchMode(bType);
      em3d.setBenchMode(bType);
      mech3d.setBenchMode(bType);
      hw3d.setStageLayout(bType, Boolean(curr.spec.hasFgenCro));

      if (isOptics) opt3d.sync(curr.optics);
      else if (bType === 'optics_microscope') optics2_3d.syncMicroscope(curr.microscope);
      else if (bType === 'optics_laser') optics2_3d.syncLaser(curr.laser);
      else if (bType === 'optics_planck') optics2_3d.syncPlanck(curr.planck);
      else if (bType === 'sensor_pt100') sensors3d.syncPt100(curr.pt100);
      else if (bType === 'sensor_hall') sensors3d.syncHall(curr.hall);
      else if (bType === 'sensor_ultrasonic') sensors3d.syncUltrasonic(curr.ultrasonic);
      else if (bType === 'em_sem' || bType === 'em_tem') em3d.sync(curr.electronScope);
      else if (bType === 'mech_force_table' || bType === 'mech_force_board' || bType === 'mech_nonconcurrent') {
        mech3d.syncForceRig(curr.mechForceRig);
      } else if (bType === 'mech_bell_crank') mech3d.syncBellCrank(curr.mechBellCrank);
      else if (bType === 'mech_jib_crane') mech3d.syncJibCrane(curr.mechJibCrane);
      else if (bType === 'mech_beam') mech3d.syncBeam(curr.mechBeam);
      else if (bType === 'mech_friction') mech3d.syncFriction(curr.mechFriction);
      else if (bType === 'mech_restitution') mech3d.syncRestitution(curr.mechRestitution);
      else if (bType === 'mech_robot_dh') mech3d.syncRobot(curr.mechRobot);
      else if (bType === 'mech_code_vector') mech3d.syncCodeVector(curr.mechCodeVector);
      else if (bType === 'mech_code_beam') mech3d.syncCodeBeam(curr.mechCodeBeam);
      controller.scene.updateMatrixWorld(true);

      hw3d.sync(
        curr.psu,
        curr.dmm,
        curr.solved.ch1State,
        curr.solved.ch2State,
        curr.solved.dmmReading,
        curr.fgen,
        curr.solvedTransient,
        curr.solved.netlist.terminalToNet,
        curr.psuHvUnlocked,
      );
      if (isBreadboard) {
        bb3d.sync(curr.components, curr.selectedHole, curr.hoveredId, curr.selectedComponentId);
      } else if (bType === 'ac_rlc') {
        ac3d.syncRlc(curr.acRlc, curr.solvedAcRlc);
      } else if (bType === 'three_phase') {
        ac3d.syncThreePhase(curr.threePhase, curr.solvedThreePhase);
      } else if (bType === 'transformer') {
        machines3d.syncTransformer(curr.transformer, curr.solvedTransformer);
      } else if (bType === 'dc_machine') {
        machines3d.syncDcMachine(curr.dcMachine, curr.solvedDcMachine);
      }

      const poses = new Map<TerminalRef, WireTerminalPose>([
        ...hw3d.getTerminalPoses(),
        ...(isOptics
          ? opt3d.getTerminalPoses()
          : isBreadboard
            ? bb3d.getHolePoses()
            : bType === 'transformer' || bType === 'dc_machine'
              ? machines3d.getTerminalPoses()
              : ac3d.getTerminalPoses()),
      ]);
      const obstacles: ChassisObstacle[] = [
        ...hw3d.getObstacles(),
        ...(isOptics
          ? opt3d.getObstacles()
          : isBreadboard
            ? bb3d.getObstacles()
            : bType === 'transformer' || bType === 'dc_machine'
              ? machines3d.getObstacles()
              : ac3d.getObstacles()),
      ];
      harness.sync(curr.wires, poses, obstacles, curr.hoveredId);
    };

    syncSceneNow();

    let knobDrag: {
      ch: 'ch1' | 'ch2';
      param: 'coarseV' | 'fineV' | 'currentLimitA';
      startY: number;
      startVal: number;
    } | null = null;
    let planckKnobDrag: { startY: number; startVolts: number } | null = null;
    let variacDrag: { startY: number; startVolts: number } | null = null;
    let pulleyDrag: { index: number; variant: 'table' | 'wallBoard' } | null = null;
    let nonConcDrag: { index: number } | null = null;
    let bellLoadDrag: { index: number } | null = null;
    let bellTensionDrag: { startY: number; startTensionN: number } | null = null;
    let beamLoadDrag: { index: number } | null = null;
    let beamSupportDrag: { which: 'A' | 'B' } | null = null;

    let wireDragStart: TerminalRef | null = null;
    let lastHoverLabel: string | null = null;

    const resolveTerminalAtRay = (raycaster: THREE.Raycaster): TerminalRef | null => {
      const hwHits = raycaster.intersectObjects(hw3d.getInteractiveTargets(), true);
      if (hwHits.length > 0) {
        const act = hwHits[0].object.userData.instrumentAction as InstrumentControlAction | undefined;
        if (act?.kind === 'terminal') return act.terminal;
      }
      if (opt3d.group.visible) {
        const optHits = raycaster.intersectObjects(opt3d.getInteractiveTargets(), true);
        if (optHits.length > 0) {
          const act = optHits[0].object.userData.opticalAction as OpticalPickAction | undefined;
          if (act?.kind === 'terminal') return act.terminal;
        }
      }
      if (ac3d.group.visible) {
        const acHits = raycaster.intersectObjects(ac3d.getInteractiveTargets(), true);
        if (acHits.length > 0) {
          const act = acHits[0].object.userData.acAction as AcBenchPickAction | undefined;
          if (act?.kind === 'terminal') return act.terminal;
        }
      }
      if (machines3d.group.visible) {
        const mHits = raycaster.intersectObjects(machines3d.getInteractiveTargets(), true);
        if (mHits.length > 0) {
          const act = mHits[0].object.userData.machineAction as MachinesPickAction | undefined;
          if (act?.kind === 'terminal') return act.terminal;
        }
      }
      const bbHit = bb3d.pick(raycaster);
      if (bbHit?.kind === 'hole') return bbHit.id;
      return null;
    };

    controller.setPickHandler({
      onPointerMove: (raycaster) => {
        const hwHits = raycaster.intersectObjects(hw3d.getInteractiveTargets(), true);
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

        if (opt3d.group.visible) {
          const optHits = raycaster.intersectObjects(opt3d.getInteractiveTargets(), true);
          if (optHits.length > 0) {
            const label = (optHits[0].object.userData.hoverLabel as string | undefined) ?? null;
            if (label !== lastHoverLabel) {
              lastHoverLabel = label;
              labRef.current.setHoveredId(label);
            }
            return 'pointer';
          }
        }

        if (optics2_3d.group.visible) {
          const o2Hits = raycaster.intersectObjects(optics2_3d.getInteractiveTargets(), true);
          if (o2Hits.length > 0) {
            const label = (o2Hits[0].object.userData.hoverLabel as string | undefined) ?? null;
            if (label !== lastHoverLabel) {
              lastHoverLabel = label;
              labRef.current.setHoveredId(label);
            }
            const oAct = o2Hits[0].object.userData.optics2Action as Optics2PickAction | undefined;
            return oAct?.kind === 'optics2-planck-voltage-drag' ? 'ns-resize' : 'pointer';
          }
        }

        if (sensors3d.group.visible) {
          const sHits = raycaster.intersectObjects(sensors3d.getInteractiveTargets(), true);
          if (sHits.length > 0) {
            const label = (sHits[0].object.userData.hoverLabel as string | undefined) ?? null;
            if (label !== lastHoverLabel) {
              lastHoverLabel = label;
              labRef.current.setHoveredId(label);
            }
            return 'pointer';
          }
        }

        if (em3d.group.visible) {
          const eHits = raycaster.intersectObjects(em3d.getInteractiveTargets(), true);
          if (eHits.length > 0) {
            const label = (eHits[0].object.userData.hoverLabel as string | undefined) ?? null;
            if (label !== lastHoverLabel) {
              lastHoverLabel = label;
              labRef.current.setHoveredId(label);
            }
            return 'pointer';
          }
        }

        if (mech3d.group.visible) {
          const mcHits = raycaster.intersectObjects(mech3d.getInteractiveTargets(), true);
          if (mcHits.length > 0) {
            const label = (mcHits[0].object.userData.hoverLabel as string | undefined) ?? null;
            if (label !== lastHoverLabel) {
              lastHoverLabel = label;
              labRef.current.setHoveredId(label);
            }
            const act = mcHits[0].object.userData.mechAction as MechPickAction | undefined;
            return act?.kind === 'force-pulley-drag' ||
              act?.kind === 'nonconc-drag' ||
              act?.kind === 'bell-load-drag' ||
              act?.kind === 'beam-load-drag' ||
              act?.kind === 'beam-support-drag'
              ? 'grab'
              : act?.kind === 'bell-tension-drag'
                ? 'ns-resize'
                : 'pointer';
          }
        }

        if (ac3d.group.visible) {
          const acHits = raycaster.intersectObjects(ac3d.getInteractiveTargets(), true);
          if (acHits.length > 0) {
            const label = (acHits[0].object.userData.hoverLabel as string | undefined) ?? null;
            if (label !== lastHoverLabel) {
              lastHoverLabel = label;
              labRef.current.setHoveredId(label);
            }
            const act = acHits[0].object.userData.acAction as AcBenchPickAction | undefined;
            return act?.kind === '3p-variac-drag' ? 'ns-resize' : 'pointer';
          }
        }

        if (machines3d.group.visible) {
          const mHits = raycaster.intersectObjects(machines3d.getInteractiveTargets(), true);
          if (mHits.length > 0) {
            const label = (mHits[0].object.userData.hoverLabel as string | undefined) ?? null;
            if (label !== lastHoverLabel) {
              lastHoverLabel = label;
              labRef.current.setHoveredId(label);
            }
            return 'pointer';
          }
        }

        const wireHits = raycaster.intersectObjects(harness.wireMeshes, false);
        if (wireHits.length > 0) {
          const wireId = (wireHits[0].object.userData.pickWireId as string | undefined) ?? null;
          if (wireId !== lastHoverLabel) {
            lastHoverLabel = wireId;
            labRef.current.setHoveredId(wireId);
          }
          return 'pointer';
        }

        const bbHit = bb3d.pick(raycaster);
        if (bbHit) {
          const nextHover = bbHit.kind === 'component' ? bbHit.id : bbHit.label;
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

        const hwHits = raycaster.intersectObjects(hw3d.getInteractiveTargets(), true);
        if (hwHits.length > 0) {
          const act = hwHits[0].object.userData.instrumentAction as InstrumentControlAction | undefined;
          if (act) {
            switch (act.kind) {
              case 'psu-power':
                if (act.ch === 'all') {
                  const nextOn = !(curr.psu.ch1.powerOn || curr.psu.ch2.powerOn);
                  curr.updatePsuChannel('ch1', { powerOn: nextOn });
                  curr.updatePsuChannel('ch2', { powerOn: nextOn });
                } else {
                  curr.updatePsuChannel(act.ch, { powerOn: !curr.psu[act.ch].powerOn });
                }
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
              case 'dmm-backlight':
                hw3d.toggleDmmBacklight();
                syncSceneNow();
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

        if (opt3d.group.visible) {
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
        }

        if (optics2_3d.group.visible) {
          const o2Hits = raycaster.intersectObjects(optics2_3d.getInteractiveTargets(), true);
          if (o2Hits.length > 0) {
            const act = o2Hits[0].object.userData.optics2Action as Optics2PickAction | undefined;
            if (act) {
              if (act.kind === 'optics2-medium-cycle') {
                const order = ['air', 'water', 'oil'] as const;
                const next = order[(order.indexOf(curr.microscope.medium) + 1) % order.length];
                curr.updateMicroscope({ medium: next });
                return true;
              }
              if (act.kind === 'optics2-laser-cycle') {
                const order = [632.8, 532, 405];
                const idx = order.indexOf(curr.laser.wavelengthNm);
                curr.updateLaser({ wavelengthNm: order[(idx + 1) % order.length] });
                return true;
              }
              if (act.kind === 'optics2-planck-power-toggle') {
                curr.updatePlanck({ powerOn: !curr.planck.powerOn });
                return true;
              }
              if (act.kind === 'optics2-planck-display-toggle') {
                curr.updatePlanck({
                  displayMode: curr.planck.displayMode === 'CURRENT' ? 'VOLTAGE' : 'CURRENT',
                });
                return true;
              }
              if (act.kind === 'optics2-planck-multiplier-cycle') {
                const ranges = [1, 0.1, 0.01, 0.001] as const;
                const idx = ranges.indexOf(curr.planck.currentMultiplier);
                curr.updatePlanck({ currentMultiplier: ranges[(idx + 1) % ranges.length] });
                return true;
              }
              if (act.kind === 'optics2-planck-intensity-cycle') {
                const steps = [0, 25, 50, 75, 100];
                const idx = steps.indexOf(curr.planck.lampIntensityPct);
                curr.updatePlanck({ lampIntensityPct: steps[(idx + 1) % steps.length] });
                return true;
              }
              if (act.kind === 'optics2-planck-voltage-drag') {
                planckKnobDrag = { startY: event.clientY, startVolts: curr.planck.retardingVoltsV };
                return true;
              }
              if (act.kind === 'optics2-planck-polarity-toggle') {
                curr.updatePlanck({
                  voltageDirection: curr.planck.voltageDirection === 'reverse' ? 'forward' : 'reverse',
                });
                return true;
              }
              if (act.kind === 'optics2-planck-filter-toggle') {
                curr.updatePlanck({ filterInstalled: !curr.planck.filterInstalled });
                return true;
              }
              if (act.kind === 'optics2-planck-filter-set') {
                curr.updatePlanck({ filterInstalled: true, wavelengthNm: act.wavelengthNm });
                return true;
              }
            }
          }
        }

        if (sensors3d.group.visible) {
          const sHits = raycaster.intersectObjects(sensors3d.getInteractiveTargets(), true);
          if (sHits.length > 0) {
            const act = sHits[0].object.userData.sensorAction as SensorPickAction | undefined;
            if (act) {
              if (act.kind === 'pt100-stirrer-toggle') {
                curr.updatePt100({ stirrerOn: !curr.pt100.stirrerOn });
                return true;
              }
              if (act.kind === 'pt100-wire-toggle') {
                curr.updatePt100({ twoWireFault: !curr.pt100.twoWireFault });
                return true;
              }
              if (act.kind === 'hall-polarity-flip') {
                const flipped = Number((-curr.hall.coilCurrentA).toFixed(1));
                curr.updateHall({ coilCurrentA: Object.is(flipped, -0) ? 0 : flipped });
                return true;
              }
              if (act.kind === 'hall-sample-cycle') {
                const order = ['ge_p', 'ge_n', 'inas_n'] as const;
                const next = order[(order.indexOf(curr.hall.sampleId) + 1) % order.length];
                curr.updateHall({ sampleId: next });
                return true;
              }
              if (act.kind === 'ultra-tilt-toggle') {
                curr.updateUltrasonic({
                  reflectorAngleDeg: curr.ultrasonic.reflectorAngleDeg === 0 ? 35 : 0,
                });
                return true;
              }
            }
          }
        }

        if (em3d.group.visible) {
          const eHits = raycaster.intersectObjects(em3d.getInteractiveTargets(), true);
          if (eHits.length > 0) {
            const act = eHits[0].object.userData.emAction as ElectronScopePickAction | undefined;
            if (act) {
              if (act.kind === 'em-mode-toggle') {
                if (curr.electronScope.scope === 'SEM') {
                  curr.updateElectronScope({
                    detectorMode: curr.electronScope.detectorMode === 'SE' ? 'BSE' : 'SE',
                  });
                } else {
                  curr.updateElectronScope({
                    temMode: curr.electronScope.temMode === 'BRIGHT_FIELD' ? 'SAED' : 'BRIGHT_FIELD',
                  });
                }
                return true;
              }
              if (act.kind === 'em-specimen-cycle') {
                const order = ['au_nanoparticles', 'al_cu_grain', 'si_microchip'] as const;
                const next = order[(order.indexOf(curr.electronScope.specimenId) + 1) % order.length];
                curr.updateElectronScope({ specimenId: next });
                return true;
              }
              if (act.kind === 'em-kv-cycle') {
                const steps = curr.electronScope.scope === 'TEM' ? [80, 120, 200] : [5, 15, 30];
                const idx = steps.indexOf(curr.electronScope.beamKv);
                curr.updateElectronScope({ beamKv: steps[(idx + 1) % steps.length] });
                return true;
              }
            }
          }
        }

        if (mech3d.group.visible) {
          const mcHits = raycaster.intersectObjects(mech3d.getInteractiveTargets(), true);
          if (mcHits.length > 0) {
            const act = mcHits[0].object.userData.mechAction as MechPickAction | undefined;
            if (act) {
              if (act.kind === 'force-pulley-drag') {
                pulleyDrag = { index: act.index, variant: act.variant };
                return true;
              }
              if (act.kind === 'nonconc-drag') {
                if (curr.mechForceRig.variant === 'lami') {
                  const f = curr.mechForceRig.forces[act.index];
                  if (f) {
                    const next = curr.mechForceRig.forces.map((item, i) =>
                      i === act.index ? { ...item, magnitudeN: Number(((item.magnitudeN + 2) % 32 || 2).toFixed(1)) } : item,
                    );
                    curr.updateMechForceRig({ forces: next });
                  }
                } else {
                  nonConcDrag = { index: act.index };
                }
                return true;
              }
              if (act.kind === 'bell-load-drag') {
                bellLoadDrag = { index: act.index };
                return true;
              }
              if (act.kind === 'bell-tension-drag') {
                bellTensionDrag = { startY: event.clientY, startTensionN: curr.mechBellCrank.springTensionN };
                return true;
              }
              if (act.kind === 'beam-load-drag') {
                beamLoadDrag = { index: act.index };
                return true;
              }
              if (act.kind === 'beam-support-drag') {
                beamSupportDrag = { which: act.which };
                return true;
              }
              if (act.kind === 'force-select') {
                const f = curr.mechForceRig.forces[act.index];
                if (f) {
                  const next = curr.mechForceRig.forces.map((item, i) =>
                    i === act.index ? { ...item, magnitudeN: Number(((item.magnitudeN + 2) % 32 || 2).toFixed(1)) } : item,
                  );
                  curr.updateMechForceRig({ forces: next });
                }
                return true;
              }
              if (act.kind === 'bell-tension-nudge') {
                const nextT = curr.mechBellCrank.springTensionN + act.deltaN;
                curr.updateMechBellCrank({ springTensionN: nextT > 55 ? 10 : nextT });
                return true;
              }
              if (act.kind === 'jib-load-cycle') {
                const steps = [20, 40, 60, 80, 100];
                const idx = steps.indexOf(curr.mechJibCrane.loadN);
                curr.updateMechJibCrane({ loadN: steps[(idx + 1) % steps.length] });
                return true;
              }
              if (act.kind === 'jib-tie-nudge') {
                const next = Number((curr.mechJibCrane.tieLengthM + act.deltaM).toFixed(2));
                curr.updateMechJibCrane({ tieLengthM: next > 2.0 ? 0.9 : next });
                return true;
              }
              if (act.kind === 'friction-surface-cycle') {
                const order = ['wood_wood', 'steel_wood', 'brass_steel', 'glass_glass'] as const;
                const nextId = order[(order.indexOf(curr.mechFriction.surfaceId as typeof order[number]) + 1) % order.length];
                const muMap = {
                  wood_wood: [0.42, 0.28],
                  steel_wood: [0.45, 0.3],
                  brass_steel: [0.35, 0.22],
                  glass_glass: [0.9, 0.4],
                } as const;
                curr.updateMechFriction({
                  surfaceId: nextId,
                  muStatic: muMap[nextId][0],
                  muKinetic: muMap[nextId][1],
                });
                return true;
              }
              if (act.kind === 'friction-angle-nudge') {
                const next = curr.mechFriction.inclineDeg + act.deltaDeg;
                curr.updateMechFriction({ inclineDeg: next > 55 ? 5 : next });
                return true;
              }
              if (act.kind === 'restitution-drop') {
                curr.updateMechRestitution({ dropSeq: curr.mechRestitution.dropSeq + 1 });
                return true;
              }
              if (act.kind === 'restitution-material-cycle') {
                const order = ['steel_steel', 'glass_marble', 'rubber_steel', 'brass_wood', 'putty'] as const;
                const eMap = { steel_steel: 0.88, glass_marble: 0.82, rubber_steel: 0.72, brass_wood: 0.52, putty: 0.08 } as const;
                const nextId = order[(order.indexOf(curr.mechRestitution.materialId as typeof order[number]) + 1) % order.length];
                curr.updateMechRestitution({
                  materialId: nextId,
                  restitutionE: eMap[nextId],
                  dropSeq: curr.mechRestitution.dropSeq + 1,
                });
                return true;
              }
              if (act.kind === 'beam-udl-toggle' && curr.spec.benchType === 'mech_beam') {
                curr.updateMechBeam({ udlEnabled: !curr.mechBeam.udlEnabled });
                return true;
              }
            }
          }
        }

        if (ac3d.group.visible) {
          const acHits = raycaster.intersectObjects(ac3d.getInteractiveTargets(), true);
          if (acHits.length > 0) {
            const act = acHits[0].object.userData.acAction as AcBenchPickAction | undefined;
            if (act) {
              if (act.kind === 'rlc-dial') {
                const R_STEPS = [10, 20, 50, 100];
                const L_STEPS = [0.005, 0.01, 0.015, 0.03];
                const C_STEPS = [0.22e-6, 0.47e-6, 1e-6, 2.2e-6];
                if (act.element === 'R') {
                  const idx = R_STEPS.indexOf(curr.acRlc.rOhms);
                  curr.updateAcRlc({ rOhms: R_STEPS[(idx + 1) % R_STEPS.length] });
                } else if (act.element === 'L') {
                  const idx = L_STEPS.indexOf(curr.acRlc.lHenries);
                  curr.updateAcRlc({ lHenries: L_STEPS[(idx + 1) % L_STEPS.length] });
                } else {
                  const idx = C_STEPS.indexOf(curr.acRlc.cFarads);
                  curr.updateAcRlc({ cFarads: C_STEPS[(idx + 1) % C_STEPS.length] });
                }
                return true;
              }
              if (act.kind === '3p-breaker') {
                if (act.line === 'N') {
                  const nextConnected = !(curr.threePhase.neutralConnected && !curr.threePhase.openLines.N);
                  curr.updateThreePhase({
                    neutralConnected: nextConnected,
                    openLines: { ...curr.threePhase.openLines, N: !nextConnected },
                  });
                } else {
                  const nextOpen = {
                    ...curr.threePhase.openLines,
                    [act.line]: !curr.threePhase.openLines[act.line],
                  };
                  curr.updateThreePhase({ openLines: nextOpen });
                }
                return true;
              }
              if (act.kind === '3p-variac-drag') {
                variacDrag = { startY: event.clientY, startVolts: curr.threePhase.lineVoltageRmsV };
                return true;
              }
              if (act.kind === '3p-star-delta') {
                curr.setThreePhaseConnection(curr.threePhase.connection === 'STAR' ? 'DELTA' : 'STAR');
                return true;
              }
              if (act.kind === '3p-cam-switch') {
                const nextSteps: [number, number, number] = [...curr.threePhase.loadSteps] as [
                  number,
                  number,
                  number,
                ];
                nextSteps[act.phaseIdx] =
                  nextSteps[act.phaseIdx] === act.stepCount ? act.stepCount - 1 : act.stepCount;
                curr.updateThreePhase({ loadSteps: nextSteps });
                return true;
              }
              if (act.kind === '3p-probe-toggle') {
                curr.updateThreePhase({
                  meterProbeMode: curr.threePhase.meterProbeMode === 'LINE' ? 'PHASE' : 'LINE',
                });
                return true;
              }
              if (act.kind === 'terminal') {
                const t = act.terminal;
                if (curr.selectedHole && curr.selectedHole !== t) {
                  curr.addWire(curr.selectedHole, t, '#38bdf8');
                  curr.setSelectedHole(null);
                  wireDragStart = null;
                } else {
                  curr.setSelectedHole(t);
                  wireDragStart = t;
                }
                return true;
              }
            }
          }
        }

        if (machines3d.group.visible) {
          const mHits = raycaster.intersectObjects(machines3d.getInteractiveTargets(), true);
          if (mHits.length > 0) {
            const act = mHits[0].object.userData.machineAction as MachinesPickAction | undefined;
            if (act) {
              if (act.kind === 'xf-mode-cycle') {
                const order = ['OC', 'SC', 'LOAD'] as const;
                const next = order[(order.indexOf(curr.transformer.mode) + 1) % order.length];
                curr.setTransformerMode(next);
                return true;
              }
              if (act.kind === 'dcm-explode') {
                curr.updateDcMachine({ explodedCutout: !curr.dcMachine.explodedCutout });
                return true;
              }
              if (act.kind === 'dcm-field-fault') {
                curr.updateDcMachine({ fieldOpenFault: !curr.dcMachine.fieldOpenFault });
                return true;
              }
              if (act.kind === 'dcm-mode-toggle') {
                const nextMode = curr.dcMachine.mode === 'MOTOR' ? 'GENERATOR' : 'MOTOR';
                curr.updateDcMachine({
                  mode: nextMode,
                  ...(nextMode === 'GENERATOR' ? { fieldOpenFault: false } : {}),
                });
                return true;
              }
              if (act.kind === 'terminal') {
                const t = act.terminal;
                if (curr.selectedHole && curr.selectedHole !== t) {
                  curr.addWire(curr.selectedHole, t, '#38bdf8');
                  curr.setSelectedHole(null);
                  wireDragStart = null;
                } else {
                  curr.setSelectedHole(t);
                  wireDragStart = t;
                }
                return true;
              }
            }
          }
        }

        // Click wire to unplug it cleanly
        const wireHits = raycaster.intersectObjects(harness.wireMeshes, false);
        if (wireHits.length > 0) {
          const wireId = wireHits[0].object.userData.pickWireId as string | undefined;
          if (wireId) {
            curr.removeWire(wireId);
            curr.setHoveredId(null);
            return true;
          }
        }

        const bbHit = bb3d.pick(raycaster);
        if (!bbHit) return false;

        if (bbHit.kind === 'hole') {
          const t = bbHit.id;
          // If placing custom component via 3D holes, route click into placing state!
          if (curr.placingPart) {
            curr.pickHoleForPlacing(t);
            return true;
          }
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
          const clickedComp = curr.components.find((c) => c.id === bbHit.id);
          if (clickedComp?.kind === 'switch') {
            curr.toggleSwitchComponent(clickedComp.id);
          }
          curr.setSelectedComponentId(bbHit.id);
          curr.setHoveredId(bbHit.id);
          return true;
        }

        return false;
      },

      onPointerDrag: (raycaster, _ndc, event) => {
        if (pulleyDrag) {
          const hit = new THREE.Vector3();
          if (pulleyDrag.variant === 'table') {
            const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.44);
            if (raycaster.ray.intersectPlane(plane, hit)) {
              const deg = Number((((Math.atan2(-hit.z, hit.x) * 180) / Math.PI + 360) % 360).toFixed(1));
              const next = labRef.current.mechForceRig.forces.map((item, i) =>
                i === pulleyDrag!.index ? { ...item, angleDeg: Math.round(deg * 2) / 2 } : item,
              );
              labRef.current.updateMechForceRig({ forces: next });
            }
          } else {
            // Hanging Wall Board corner pulley drag on z = 0.06 plane
            const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.06);
            if (raycaster.ray.intersectPlane(plane, hit)) {
              const isLeft = pulleyDrag.index === 0;
              const holeX = isLeft ? -0.46 : 0.46;
              const holeY = 1.64;
              const rawDeg = ((Math.atan2(hit.y - holeY, hit.x - holeX) * 180) / Math.PI + 360) % 360;
              const clamped = isLeft ? clamp(rawDeg, 95, 175) : clamp(rawDeg, 5, 85);
              const next = labRef.current.mechForceRig.forces.map((item, i) =>
                i === pulleyDrag!.index ? { ...item, angleDeg: Math.round(clamped * 2) / 2 } : item,
              );
              labRef.current.updateMechForceRig({ forces: next });
            }
          }
          return true;
        }
        if (nonConcDrag) {
          const hit = new THREE.Vector3();
          const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.06);
          if (raycaster.ray.intersectPlane(plane, hit)) {
            const barL = Math.max(0.4, labRef.current.mechForceRig.barLengthM);
            const rawX = ((hit.x / 1.15) + 0.5) * barL;
            const snappedX = Number((Math.round(clamp(rawX, 0.08, barL - 0.08) / 0.05) * 0.05).toFixed(2));
            const rawY = clamp(hit.y - 1.46, -0.18, 0.18);
            const snappedY = rawY > 0.09 ? 0.18 : rawY < -0.09 ? -0.18 : 0;
            const next = labRef.current.mechForceRig.forces.map((item, i) =>
              i === nonConcDrag!.index ? { ...item, xM: snappedX, yM: snappedY } : item,
            );
            labRef.current.updateMechForceRig({ forces: next });
          }
          return true;
        }
        if (bellLoadDrag) {
          const hit = new THREE.Vector3();
          const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.05);
          if (raycaster.ray.intersectPlane(plane, hit)) {
            // Lever fulcrum sits at x = -0.25; arm maps [0.05, 0.40] m -> * 4.2 scene units rightward (+X)
            const rawDist = (hit.x - (-0.25)) / 4.2;
            const snapped = Number((Math.round(clamp(rawDist, 0.05, 0.4) / 0.01) * 0.01).toFixed(2));
            const nextLoads = labRef.current.mechBellCrank.loads.map((item, i) =>
              i === bellLoadDrag!.index ? { ...item, distanceM: snapped } : item,
            );
            labRef.current.updateMechBellCrank({ loads: nextLoads });
          }
          return true;
        }
        if (bellTensionDrag) {
          const dy = bellTensionDrag.startY - event.clientY;
          const nextT = Number((Math.round(clamp(bellTensionDrag.startTensionN + (dy / 140) * 40, 0, 60) / 0.5) * 0.5).toFixed(1));
          labRef.current.updateMechBellCrank({ springTensionN: nextT });
          return true;
        }
        if (beamLoadDrag) {
          const hit = new THREE.Vector3();
          const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
          if (raycaster.ray.intersectPlane(plane, hit)) {
            const c = labRef.current;
            const isCodeBeam = c.spec.benchType === 'mech_code_beam';
            const beamL = Math.max(0.5, isCodeBeam ? c.mechCodeBeam.lengthM : c.mechBeam.lengthM);
            const step = beamL <= 1.25 ? 0.01 : 0.1;
            const rawX = ((hit.x / 4.4) + 0.5) * beamL;
            const snapped = Number((Math.round(clamp(rawX, 0, beamL) / step) * step).toFixed(2));
            if (isCodeBeam) {
              if (beamLoadDrag.index === 0) c.updateMechCodeBeam({ x1M: snapped });
              else if (beamLoadDrag.index === 1) c.updateMechCodeBeam({ x2M: snapped });
            } else {
              const nextLoads = c.mechBeam.pointLoads.map((p, i) =>
                i === beamLoadDrag!.index ? { ...p, xM: snapped } : p,
              );
              c.updateMechBeam({ pointLoads: nextLoads });
            }
          }
          return true;
        }
        if (beamSupportDrag) {
          const hit = new THREE.Vector3();
          const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
          if (raycaster.ray.intersectPlane(plane, hit)) {
            const c = labRef.current;
            const isCodeBeam = c.spec.benchType === 'mech_code_beam';
            const cfg = isCodeBeam ? c.mechCodeBeam : c.mechBeam;
            const beamL = Math.max(0.5, cfg.lengthM);
            const step = beamL <= 1.25 ? 0.05 : 0.25;
            const rawX = ((hit.x / 4.4) + 0.5) * beamL;
            if (beamSupportDrag.which === 'A') {
              const clamped = clamp(rawX, 0, Math.min(beamL * 0.45, cfg.supportBXM - beamL * 0.1));
              const val = Number((Math.round(clamped / step) * step).toFixed(2));
              if (isCodeBeam) c.updateMechCodeBeam({ supportAXM: val });
              else c.updateMechBeam({ supportAXM: val });
            } else {
              const clamped = clamp(rawX, Math.max(beamL * 0.55, cfg.supportAXM + beamL * 0.1), beamL);
              const val = Number((Math.round(clamped / step) * step).toFixed(2));
              if (isCodeBeam) c.updateMechCodeBeam({ supportBXM: val });
              else c.updateMechBeam({ supportBXM: val });
            }
          }
          return true;
        }
        if (variacDrag) {
          const dy = variacDrag.startY - event.clientY;
          const next = Math.round(clamp(variacDrag.startVolts + (dy / 160) * 340, 100, 440) / 5) * 5;
          labRef.current.updateThreePhase({ lineVoltageRmsV: next });
          return true;
        }
        if (planckKnobDrag) {
          const dy = planckKnobDrag.startY - event.clientY;
          const next = Number((Math.round(clamp(planckKnobDrag.startVolts + (dy / 160) * 2.5, 0, 2.5) / 0.01) * 0.01).toFixed(2));
          labRef.current.updatePlanck({ retardingVoltsV: next });
          return true;
        }
        if (knobDrag) {
          const dy = knobDrag.startY - event.clientY;
          const { ch, param, startVal } = knobDrag;
          let next = startVal;
          if (param === 'coarseV') {
            const maxCoarse = labRef.current.psuHvUnlocked ? 250 : 30;
            next = Math.round(clamp(startVal + (dy / 140) * maxCoarse, 0, maxCoarse));
          } else if (param === 'fineV') {
            next = Number((Math.round(clamp(startVal + dy / 120, 0, 1) / 0.05) * 0.05).toFixed(2));
          } else {
            next = Number(
              (Math.round(clamp(startVal + (dy / 120) * 1.49, 0.01, 1.5) / 0.01) * 0.01).toFixed(2),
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
        if (wireDragStart && controllerRef.current && !labRef.current.placingPart) {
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
        planckKnobDrag = null;
        variacDrag = null;
        pulleyDrag = null;
        nonConcDrag = null;
        bellLoadDrag = null;
        bellTensionDrag = null;
        beamLoadDrag = null;
        beamSupportDrag = null;
        wireDragStart = null;
      },

      onUpdate: (dt) => {
        hw3d.update(dt);
        machines3d.update(dt);
        sensors3d.update(dt);
        mech3d.update(dt, labRef.current.mechFriction.inclineDeg);
      },
    });

    return () => {
      controller.setPickHandler(null);
      harness.dispose();
      hw3d.dispose();
      opt3d.dispose();
      bb3d.dispose();
      ac3d.dispose();
      machines3d.dispose();
      optics2_3d.dispose();
      sensors3d.dispose();
      em3d.dispose();
      mech3d.dispose();
      instrumentsRef.current = null;
      opticsRef.current = null;
      breadboardRef.current = null;
      acBenchRef.current = null;
      machinesRef.current = null;
      optics2Ref.current = null;
      sensorsRef.current = null;
      emRef.current = null;
      mechRef.current = null;
      harnessRef.current = null;
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const hw3d = instrumentsRef.current;
    const opt3d = opticsRef.current;
    const bb3d = breadboardRef.current;
    const ac3d = acBenchRef.current;
    const machines3d = machinesRef.current;
    const harness = harnessRef.current;
    const controller = controllerRef.current;
    if (!hw3d || !opt3d || !bb3d || !ac3d || !machines3d || !harness || !controller) return;

    const bType = spec.benchType;
    const isOptics = bType === 'optics';
    const isBreadboard = bType === 'breadboard';
    opt3d.group.visible = isOptics;
    bb3d.group.visible = isBreadboard;
    ac3d.setBenchMode(bType);
    machines3d.setBenchMode(bType);
    optics2Ref.current?.setBenchMode(bType);
    sensorsRef.current?.setBenchMode(bType);
    emRef.current?.setBenchMode(bType);
    mechRef.current?.setBenchMode(bType);
    hw3d.setStageLayout(bType, Boolean(spec.hasFgenCro));
    if (bType === 'optics_microscope') optics2Ref.current?.syncMicroscope(lab.microscope);
    else if (bType === 'optics_laser') optics2Ref.current?.syncLaser(lab.laser);
    else if (bType === 'optics_planck') optics2Ref.current?.syncPlanck(lab.planck);
    else if (bType === 'sensor_pt100') sensorsRef.current?.syncPt100(lab.pt100);
    else if (bType === 'sensor_hall') sensorsRef.current?.syncHall(lab.hall);
    else if (bType === 'sensor_ultrasonic') sensorsRef.current?.syncUltrasonic(lab.ultrasonic);
    else if (bType === 'em_sem' || bType === 'em_tem') emRef.current?.sync(lab.electronScope);
    else if (bType === 'mech_force_table' || bType === 'mech_force_board' || bType === 'mech_nonconcurrent') {
      mechRef.current?.syncForceRig(lab.mechForceRig);
    } else if (bType === 'mech_bell_crank') mechRef.current?.syncBellCrank(lab.mechBellCrank);
    else if (bType === 'mech_jib_crane') mechRef.current?.syncJibCrane(lab.mechJibCrane);
    else if (bType === 'mech_beam') mechRef.current?.syncBeam(lab.mechBeam);
    else if (bType === 'mech_friction') mechRef.current?.syncFriction(lab.mechFriction);
    else if (bType === 'mech_restitution') mechRef.current?.syncRestitution(lab.mechRestitution);
    else if (bType === 'mech_robot_dh') mechRef.current?.syncRobot(lab.mechRobot);
    else if (bType === 'mech_code_vector') mechRef.current?.syncCodeVector(lab.mechCodeVector);
    else if (bType === 'mech_code_beam') mechRef.current?.syncCodeBeam(lab.mechCodeBeam);

    if (isOptics) opt3d.sync(lab.optics);
    controller.scene.updateMatrixWorld(true);

    hw3d.sync(
      lab.psu,
      lab.dmm,
      lab.solved.ch1State,
      lab.solved.ch2State,
      lab.solved.dmmReading,
      lab.fgen,
      lab.solvedTransient,
      lab.solved.netlist.terminalToNet,
    );
    if (isBreadboard) {
      bb3d.sync(lab.components, lab.selectedHole, lab.hoveredId, lab.selectedComponentId);
    } else if (bType === 'ac_rlc') {
      ac3d.syncRlc(lab.acRlc, lab.solvedAcRlc);
    } else if (bType === 'three_phase') {
      ac3d.syncThreePhase(lab.threePhase, lab.solvedThreePhase);
    } else if (bType === 'transformer') {
      machines3d.syncTransformer(lab.transformer, lab.solvedTransformer);
    } else if (bType === 'dc_machine') {
      machines3d.syncDcMachine(lab.dcMachine, lab.solvedDcMachine);
    }

    const poses = new Map<TerminalRef, WireTerminalPose>([
      ...hw3d.getTerminalPoses(),
      ...(isOptics
        ? opt3d.getTerminalPoses()
        : isBreadboard
          ? bb3d.getHolePoses()
          : bType === 'transformer' || bType === 'dc_machine'
            ? machines3d.getTerminalPoses()
            : ac3d.getTerminalPoses()),
    ]);
    const obstacles: ChassisObstacle[] = [
      ...hw3d.getObstacles(),
      ...(isOptics
        ? opt3d.getObstacles()
        : isBreadboard
          ? bb3d.getObstacles()
          : bType === 'transformer' || bType === 'dc_machine'
            ? machines3d.getObstacles()
            : ac3d.getObstacles()),
    ];
    harness.sync(lab.wires, poses, obstacles, lab.hoveredId);
  }, [
    spec.benchType,
    spec.hasFgenCro,
    lab.psu,
    lab.dmm,
    lab.optics,
    lab.fgen,
    lab.acRlc,
    lab.threePhase,
    lab.transformer,
    lab.dcMachine,
    lab.microscope,
    lab.laser,
    lab.planck,
    lab.pt100,
    lab.hall,
    lab.ultrasonic,
    lab.electronScope,
    lab.mechForceRig,
    lab.mechBellCrank,
    lab.mechJibCrane,
    lab.mechBeam,
    lab.mechFriction,
    lab.mechRestitution,
    lab.mechRobot,
    lab.mechCodeVector,
    lab.mechCodeBeam,
    lab.components,
    lab.wires,
    lab.selectedHole,
    lab.selectedComponentId,
    lab.hoveredId,
    lab.solved.ch1State,
    lab.solved.ch2State,
    lab.solved.dmmReading,
    lab.solvedTransient,
    lab.solvedAcRlc,
    lab.solvedThreePhase,
    lab.solvedTransformer,
    lab.solvedDcMachine,
  ]);

  useEffect(() => {
    controllerRef.current?.focusPreset(activeCamera);
  }, [activeCamera]);

  const dmmLabel =
    spec.benchType === 'ac_rlc'
      ? `AC Meter: ${((lab.solvedAcRlc?.branchCurrents.AMM?.mag ?? 0) * 1000).toFixed(1)} mA`
      : spec.benchType === 'three_phase'
        ? `3-Ph Bank: P = ${(lab.solvedThreePhase?.totalActivePowerW ?? 0).toFixed(0)} W`
        : spec.benchType === 'transformer'
          ? `XF ${lab.transformer.mode}: ${(lab.solvedTransformer?.pInputW ?? 0).toFixed(1)} W`
          : spec.benchType === 'dc_machine'
            ? `${(lab.solvedDcMachine?.speedRpm ?? 0).toFixed(0)} RPM`
            : spec.benchType === 'optics_microscope'
              ? `Pos: ${(lab.microscope.carriageMm / 10).toFixed(3)} cm (${lab.microscope.medium})`
              : spec.benchType === 'optics_laser'
                ? lab.laser.mode === 'diffraction'
                  ? `λ=${lab.laser.wavelengthNm}nm · ${lab.laser.linesPerMm} l/mm`
                  : `Fibre L=${lab.laser.fibreScreenMm}mm`
                : spec.benchType === 'optics_planck'
                  ? `Photocell ${lab.planck.wavelengthNm}nm · V=${lab.planck.retardingVoltsV.toFixed(2)}V`
                  : spec.benchType === 'sensor_pt100'
                    ? `Pt100 Bath ${lab.pt100.bathTempC.toFixed(1)}°C`
                    : spec.benchType === 'sensor_hall'
                      ? `Hall ${lab.hall.sampleId} · I_c=${lab.hall.coilCurrentA.toFixed(1)}A`
                      : spec.benchType === 'sensor_ultrasonic'
                        ? `Ultrasonic d=${lab.ultrasonic.reflectorCm.toFixed(1)}cm`
                        : spec.benchType === 'em_sem' || spec.benchType === 'em_tem'
                          ? `${lab.electronScope.scope} ${lab.electronScope.beamKv}kV · ${lab.electronScope.magnification}×`
                          : spec.benchType.startsWith('mech_')
                            ? `${spec.shortCode} Mechanics Rig`
                            : solved.dmmReading
              ? solved.dmmReading.fuseBlown
                ? 'DMM: FUSE BLOWN'
                : `DMM: ${solved.dmmReading.value.toFixed(2)} ${solved.dmmReading.unit}`
              : 'DMM: ---';

  return (
    <section className="viewport-pane" aria-label="3D Hardware Bench">
      <div ref={hostRef} className="viewport-canvas-host" data-testid="bench-canvas-host" />

      <div className="viewport-hud-top">
        <div className="camera-bar" role="toolbar" aria-label="Camera Presets">
          {presetOrder.map((presetId) => (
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
            {placingPart ? (
              <span style={{ color: placingPart.notice ? '#fbbf24' : 'var(--led-green)' }}>
                Placing {placingPart.kind} ({placingPart.pinsPicked.length}/
                {placingPart.kind === 'bjt_npn' || placingPart.kind === 'mosfet_n' ? 3 : 2} holes)
                {placingPart.notice ? ` · ${placingPart.notice}` : ''}{' '}
                <button
                  type="button"
                  onClick={() => startPlacingPart(null)}
                  style={{ background: 'none', border: 0, color: 'var(--trace)', cursor: 'pointer', fontFamily: 'var(--mono)' }}
                >
                  [cancel]
                </button>
              </span>
            ) : selectedHole ? (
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
              <span>Orbit · Click controls/jacks · {dmmLabel}</span>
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

      <ComponentFab />
    </section>
  );
}
