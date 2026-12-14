import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  SPEED_OF_LIGHT_M_S,
  areTopologiesEquivalent,
  compileBreadboardNetlist,
  createDefaultBenchRegistry,
  solveACPhasor,
  solveBeamReactions,
  solveBellCrankLever,
  solveBridgeCrossCheck,
  solveCoplanarSystem,
  solveDCMachine,
  solveDiffractionGrating,
  solveDirectCollision,
  solveElectronMicroscope,
  solveHallEffect,
  solveInclinedFriction,
  solveJibCrane,
  solveLamiTheorem,
  solveNonlinearDC,
  solveOpticalFibreNA,
  solvePlanckPhotocell,
  solvePt100,
  solveRestitutionDrop,
  solveThreePhaseSystem,
  solveTransformerBench,
  solveTransient,
  solveUltrasonic,
  solveForwardKinematics,
  evaluateVectorAlgorithmParity,
  sweepSeriesRLC,
  type ACPhasorSolution,
  type BeamLoadInput,
  type BridgeCrossCheckResult,
  type CircuitComponent,
  type CompiledNetlist,
  type DCMachineResult,
  type DmmMode,
  type DmmReading,
  type JumperWire,
  type NonlinearDCSolution,
  type RLCFrequencySweepResult,
  type SupplyState,
  type TerminalRef,
  type ThreePhaseResult,
  type TransformerBenchResult,
  type TransientSolution,
} from '@techne/engine';
import {
  exportPresetToJson,
  validateCommunityPreset,
  type PracticalBenchId,
  type PracticalBenchPreset,
} from '@techne/benches';
import {
  EXPERIMENT_ORDER,
  EXPERIMENTS,
  WAVELENGTH_FILTERS,
  experimentFromPreset,
  makeThreePhaseWires,
  makeTransformerWires,
  type AcRlcConfig,
  type DcMachineConfig,
  type DmmConfig,
  type ElectronScopeConfig,
  type ExperimentId,
  type ExperimentSpec,
  type FgenConfig,
  type HallEffectConfig,
  type LabMode,
  type MechBeamConfig,
  type MechBellCrankConfig,
  type MechCodeBeamConfig,
  type MechCodeVectorConfig,
  type MechForceRigConfig,
  type MechFrictionConfig,
  type MechJibCraneConfig,
  type MechRestitutionConfig,
  type MechRobotConfig,
  type OpticalConfig,
  type OpticsLaserConfig,
  type OpticsMicroscopeConfig,
  type OpticsPlanckConfig,
  type PsuChannelConfig,
  type PsuConfig,
  type Pt100Config,
  type ThreePhaseConfig,
  type TransformerConfig,
  type UltrasonicConfig,
  type WavelengthFilterId,
} from '../data/experiments.js';
import { decodePresetShareHash, encodePresetShareHash } from '../lab/exportUtils.js';
import type { CameraPresetId } from '../scene/SceneController.js';

export interface ObservationRow {
  id: number;
  timestamp: string;
  experimentId: ExperimentId;
  psuCh1V: number;
  psuCh2V: number;
  dmmMode: DmmMode;
  dmmValue: number;
  dmmUnit: string;
  wavelengthLabel: string;
  loadOhms: number | null;
  loadPowerMw: number | null;
  frequencyHz?: number | null;
  irradianceMwCm2?: number | null;
}

export interface SolvedLabState {
  netlist: CompiledNetlist;
  solution: NonlinearDCSolution;
  ch1State: SupplyState | null;
  ch2State: SupplyState | null;
  dmmReading: DmmReading | null;
  activeComponents: CircuitComponent[];
  solveMs: number;
}

export interface GuidedStepStatus {
  id: string;
  title: string;
  detail: string;
  completed: boolean;
}

export interface PlacingPartDraft {
  kind: 'resistor' | 'capacitor' | 'inductor' | 'diode' | 'zener' | 'bjt_npn' | 'mosfet_n' | 'switch';
  value: number; // ohms for R, uF for C, mH for L, Vz for Zener
  pinsPicked: TerminalRef[];
  notice?: string;
}

export interface LabContextValue {
  experimentId: ExperimentId;
  spec: ExperimentSpec;
  specs: Record<string, ExperimentSpec>;
  experimentOrder: string[];
  presenterMode: boolean;
  mode: LabMode;
  activeCamera: CameraPresetId;
  psu: PsuConfig;
  psuHvUnlocked: boolean;
  setPsuHvUnlocked: (v: boolean) => void;
  dmm: DmmConfig;
  optics: OpticalConfig;
  fgen: FgenConfig;
  acRlc: AcRlcConfig;
  threePhase: ThreePhaseConfig;
  transformer: TransformerConfig;
  dcMachine: DcMachineConfig;
  microscope: OpticsMicroscopeConfig;
  laser: OpticsLaserConfig;
  planck: OpticsPlanckConfig;
  pt100: Pt100Config;
  hall: HallEffectConfig;
  ultrasonic: UltrasonicConfig;
  electronScope: ElectronScopeConfig;
  mechForceRig: MechForceRigConfig;
  mechBellCrank: MechBellCrankConfig;
  mechJibCrane: MechJibCraneConfig;
  mechBeam: MechBeamConfig;
  mechFriction: MechFrictionConfig;
  mechRestitution: MechRestitutionConfig;
  mechRobot: MechRobotConfig;
  mechCodeVector: MechCodeVectorConfig;
  mechCodeBeam: MechCodeBeamConfig;
  components: CircuitComponent[];
  wires: JumperWire[];
  selectedHole: TerminalRef | null;
  selectedComponentId: string | null;
  placingPart: PlacingPartDraft | null;
  hoveredId: string | null;
  observations: ObservationRow[];
  resetCount: number;
  solved: SolvedLabState;
  solvedTransient: TransientSolution | null;
  solvedAcRlc: ACPhasorSolution | null;
  solvedAcSweep: RLCFrequencySweepResult | null;
  solvedThreePhase: ThreePhaseResult | null;
  solvedTransformer: TransformerBenchResult | null;
  solvedDcMachine: DCMachineResult | null;
  solvedCrossCheck: BridgeCrossCheckResult | null;
  guidedProgress: GuidedStepStatus[];
  topologyMatchesTarget: boolean;

  selectExperiment: (id: ExperimentId, nextMode?: LabMode) => void;
  setMode: (mode: LabMode) => void;
  setActiveCamera: (cam: CameraPresetId) => void;
  resetBench: () => void;

  updatePsuChannel: (ch: 'ch1' | 'ch2', patch: Partial<PsuChannelConfig>) => void;
  resetPsuFuse: (ch: 'ch1' | 'ch2') => void;
  updateDmm: (patch: Partial<DmmConfig>) => void;
  resetDmmFuse: () => void;
  updateOptics: (patch: Partial<OpticalConfig>) => void;
  updateFgen: (patch: Partial<FgenConfig>) => void;
  updateAcRlc: (patch: Partial<AcRlcConfig>) => void;
  updateThreePhase: (patch: Partial<ThreePhaseConfig>) => void;
  setThreePhaseConnection: (conn: 'STAR' | 'DELTA') => void;
  updateTransformer: (patch: Partial<TransformerConfig>) => void;
  setTransformerMode: (xfMode: TransformerConfig['mode']) => void;
  updateDcMachine: (patch: Partial<DcMachineConfig>) => void;
  updateMicroscope: (patch: Partial<OpticsMicroscopeConfig>) => void;
  updateLaser: (patch: Partial<OpticsLaserConfig>) => void;
  updatePlanck: (patch: Partial<OpticsPlanckConfig>) => void;
  updatePt100: (patch: Partial<Pt100Config>) => void;
  updateHall: (patch: Partial<HallEffectConfig>) => void;
  updateUltrasonic: (patch: Partial<UltrasonicConfig>) => void;
  updateElectronScope: (patch: Partial<ElectronScopeConfig>) => void;
  updateMechForceRig: (patch: Partial<MechForceRigConfig>) => void;
  updateMechBellCrank: (patch: Partial<MechBellCrankConfig>) => void;
  updateMechJibCrane: (patch: Partial<MechJibCraneConfig>) => void;
  updateMechBeam: (patch: Partial<MechBeamConfig>) => void;
  updateMechFriction: (patch: Partial<MechFrictionConfig>) => void;
  updateMechRestitution: (patch: Partial<MechRestitutionConfig>) => void;
  updateMechRobot: (patch: Partial<MechRobotConfig>) => void;
  updateMechCodeVector: (patch: Partial<MechCodeVectorConfig>) => void;
  updateMechCodeBeam: (patch: Partial<MechCodeBeamConfig>) => void;
  installFilterLens: (filterId: WavelengthFilterId) => void;
  removeFilterLens: () => void;

  setSelectedHole: (ref: TerminalRef | null) => void;
  setSelectedComponentId: (id: string | null) => void;
  startPlacingPart: (draft: Omit<PlacingPartDraft, 'pinsPicked'> | null) => void;
  pickHoleForPlacing: (hole: TerminalRef) => boolean;
  setHoveredId: (id: string | null) => void;
  addWire: (from: TerminalRef, to: TerminalRef, color?: string) => void;
  removeWire: (wireId: string) => void;
  setVariableLoadOhms: (ohms: number) => void;
  addComponent: (comp: CircuitComponent) => void;
  updateComponentValue: (compId: string, nextValue: number) => void;
  toggleSwitchComponent: (compId: string) => void;
  removeComponent: (compId: string) => void;
  toggleComponentPresent: (compId: string) => void;

  recordObservation: () => void;
  recordTrial: (patch: Partial<Omit<ObservationRow, 'id' | 'timestamp' | 'experimentId'>>) => void;
  clearObservations: () => void;
  togglePresenterMode: () => void;
  importCommunityExperiment: (
    rawJson: string,
  ) => { ok: true; id: string; warnings: string[] } | { ok: false; errors: string[] };
  exportCurrentExperimentJson: () => string;
  buildShareUrl: () => string;
  shareHashError: string | null;
  clearShareHashError: () => void;
}

const LabContext = createContext<LabContextValue | null>(null);
const benchRegistry = createDefaultBenchRegistry();
const BUILTIN_IDS = new Set<string>(EXPERIMENT_ORDER);

function cloneComponents(list: CircuitComponent[]): CircuitComponent[] {
  return structuredClone(list);
}

function getEffectiveFilterWavelength(optics: OpticalConfig): number | 'dark' {
  if (!optics.lampOn) return 'dark';
  if (!optics.lensInstalled) return 550; // Bare unfiltered broadband lamp
  const found = WAVELENGTH_FILTERS.find((f) => f.id === optics.filterId);
  return found ? found.wavelengthNm : 470;
}

function getEffectiveIrradianceMwCm2(optics: OpticalConfig): number {
  if (!optics.lampOn) return 0;
  if (optics.lensInstalled && optics.filterId === 'dark') return 0;
  const distScale = Math.max(0.25, Math.min(2.2, Math.pow(15 / Math.max(8, optics.distanceCm), 2)));
  const filterPass = optics.lensInstalled ? 0.85 : 1.0;
  return Number((optics.irradianceMwCm2 * distScale * filterPass).toFixed(3));
}

function buildEngineComponents(
  baseComponents: CircuitComponent[],
  psu: PsuConfig,
  dmm: DmmConfig,
  optics: OpticalConfig,
  fgen: FgenConfig,
  wires: JumperWire[],
): CircuitComponent[] {
  const result: CircuitComponent[] = baseComponents.map((c) => {
    if (c.kind !== 'photodiode') return c;
    return {
      ...c,
      wavelengthNm: getEffectiveFilterWavelength(optics),
      irradianceMwCm2: getEffectiveIrradianceMwCm2(optics),
    };
  });

  const wireTouches = (term: string) => wires.some((w) => w.from === term || w.to === term);

  if (psu.ch1.powerOn) {
    result.push({
      id: 'PSU_CH1',
      kind: 'dc_voltage_source',
      channelId: 'CH1',
      pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'],
      voltageV: Number((psu.ch1.coarseV + psu.ch1.fineV).toFixed(3)),
      currentLimitA: psu.ch1.currentLimitA,
      fuseLimitA: Math.max(2.0, psu.ch1.currentLimitA + 0.8),
      fuseBlown: psu.ch1.fuseBlown,
    });
  }

  if (psu.ch2.powerOn && (wireTouches('PHY8240D:CH2+') || wireTouches('PHY8240D:CH2-'))) {
    result.push({
      id: 'PSU_CH2',
      kind: 'dc_voltage_source',
      channelId: 'CH2',
      pins: ['PHY8240D:CH2+', 'PHY8240D:CH2-'],
      voltageV: Number((psu.ch2.coarseV + psu.ch2.fineV).toFixed(3)),
      currentLimitA: psu.ch2.currentLimitA,
      fuseLimitA: Math.max(2.0, psu.ch2.currentLimitA + 0.8),
      fuseBlown: psu.ch2.fuseBlown,
    });
  }

  if (wireTouches('FGEN:SIG+') || wireTouches('FGEN:GND')) {
    result.push({
      id: 'FGEN',
      kind: 'dc_voltage_source',
      pins: ['FGEN:SIG+', 'FGEN:GND'],
      voltageV: 0,
      sineOverlay: {
        amplitudeV: fgen.enabled ? fgen.amplitudeMv / 1000 : 0,
        frequencyHz: fgen.frequencyHz,
      },
    });
  }

  result.push({
    id: 'DMM1',
    kind: 'dmm',
    pins: [dmm.socket === '10A' ? 'DMM:10A' : 'DMM:VOmA', 'DMM:COM'],
    mode: dmm.mode,
    socket: dmm.socket,
    fuseBlown: dmm.fuseBlown,
  });

  return result;
}

export function LabProvider({ children }: { children: React.ReactNode }) {
  const initialSpec = EXPERIMENTS['AP-07'];

  const [experimentId, setExperimentId] = useState<ExperimentId>('AP-07');
  const [mode, setModeState] = useState<LabMode>('assisted');
  const [activeCamera, setActiveCamera] = useState<CameraPresetId>(initialSpec.defaultCamera);
  const [psu, setPsu] = useState<PsuConfig>(() => structuredClone(initialSpec.initialPsu));
  const [psuHvUnlocked, setPsuHvUnlocked] = useState<boolean>(
    () => initialSpec.initialPsu.ch1.coarseV > 30 || initialSpec.initialPsu.ch2.coarseV > 30,
  );
  const [dmm, setDmm] = useState<DmmConfig>(() => structuredClone(initialSpec.initialDmm));
  const [optics, setOptics] = useState<OpticalConfig>(() => structuredClone(initialSpec.initialOptics));
  const [fgen, setFgen] = useState<FgenConfig>(() => structuredClone(initialSpec.initialFgen));
  const [acRlc, setAcRlc] = useState<AcRlcConfig>(() => structuredClone(initialSpec.initialAcRlc));
  const [threePhase, setThreePhase] = useState<ThreePhaseConfig>(() =>
    structuredClone(initialSpec.initialThreePhase),
  );
  const [transformer, setTransformer] = useState<TransformerConfig>(() =>
    structuredClone(initialSpec.initialTransformer),
  );
  const [dcMachine, setDcMachine] = useState<DcMachineConfig>(() =>
    structuredClone(initialSpec.initialDcMachine),
  );
  const [microscope, setMicroscope] = useState<OpticsMicroscopeConfig>(() =>
    structuredClone(initialSpec.initialMicroscope),
  );
  const [laser, setLaser] = useState<OpticsLaserConfig>(() =>
    structuredClone(initialSpec.initialLaser),
  );
  const [planck, setPlanck] = useState<OpticsPlanckConfig>(() =>
    structuredClone(initialSpec.initialPlanck),
  );
  const [pt100, setPt100] = useState<Pt100Config>(() =>
    structuredClone(initialSpec.initialPt100),
  );
  const [hall, setHall] = useState<HallEffectConfig>(() =>
    structuredClone(initialSpec.initialHall),
  );
  const [ultrasonic, setUltrasonic] = useState<UltrasonicConfig>(() =>
    structuredClone(initialSpec.initialUltrasonic),
  );
  const [electronScope, setElectronScope] = useState<ElectronScopeConfig>(() =>
    structuredClone(initialSpec.initialElectronScope),
  );
  const [mechForceRig, setMechForceRig] = useState<MechForceRigConfig>(() =>
    structuredClone(initialSpec.initialMechForceRig),
  );
  const [mechBellCrank, setMechBellCrank] = useState<MechBellCrankConfig>(() =>
    structuredClone(initialSpec.initialMechBellCrank),
  );
  const [mechJibCrane, setMechJibCrane] = useState<MechJibCraneConfig>(() =>
    structuredClone(initialSpec.initialMechJibCrane),
  );
  const [mechBeam, setMechBeam] = useState<MechBeamConfig>(() =>
    structuredClone(initialSpec.initialMechBeam),
  );
  const [mechFriction, setMechFriction] = useState<MechFrictionConfig>(() =>
    structuredClone(initialSpec.initialMechFriction),
  );
  const [mechRestitution, setMechRestitution] = useState<MechRestitutionConfig>(() =>
    structuredClone(initialSpec.initialMechRestitution),
  );
  const [mechRobot, setMechRobot] = useState<MechRobotConfig>(() =>
    structuredClone(initialSpec.initialMechRobot),
  );
  const [mechCodeVector, setMechCodeVector] = useState<MechCodeVectorConfig>(() =>
    structuredClone(initialSpec.initialMechCodeVector),
  );
  const [mechCodeBeam, setMechCodeBeam] = useState<MechCodeBeamConfig>(() =>
    structuredClone(initialSpec.initialMechCodeBeam),
  );
  const [components, setComponents] = useState<CircuitComponent[]>(() => cloneComponents(initialSpec.components));
  const [wires, setWires] = useState<JumperWire[]>(() => structuredClone(initialSpec.assistedWires));
  const [selectedHole, setSelectedHole] = useState<TerminalRef | null>(null);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [placingPart, setPlacingPart] = useState<PlacingPartDraft | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [observations, setObservations] = useState<ObservationRow[]>([]);
  const [resetCount, setResetCount] = useState(0);
  const [customSpecs, setCustomSpecs] = useState<Record<string, ExperimentSpec>>({});
  const customSpecsRef = useRef(customSpecs);
  customSpecsRef.current = customSpecs;
  const [presenterMode, setPresenterMode] = useState(false);
  const [shareHashError, setShareHashError] = useState<string | null>(null);

  const wireSeqRef = useRef(100);
  const compSeqRef = useRef(10);
  const rowSeqRef = useRef(1);

  const specs = useMemo<Record<string, ExperimentSpec>>(
    () => ({ ...EXPERIMENTS, ...customSpecs }),
    [customSpecs],
  );
  const experimentOrder = useMemo<string[]>(
    () => [...EXPERIMENT_ORDER, ...Object.keys(customSpecs).filter((k) => !BUILTIN_IDS.has(k))],
    [customSpecs],
  );
  const spec = Object.hasOwn(specs, experimentId) ? specs[experimentId] : EXPERIMENTS['AP-07'];

  const solvedDc = useMemo<SolvedLabState>(() => {
    const t0 = performance.now();
    if (
      spec.benchType === 'ac_rlc' ||
      spec.benchType === 'three_phase' ||
      spec.benchType === 'transformer' ||
      spec.benchType === 'dc_machine' ||
      spec.benchType === 'optics_microscope' ||
      spec.benchType === 'optics_laser' ||
      spec.benchType === 'optics_planck' ||
      spec.benchType === 'sensor_pt100' ||
      spec.benchType === 'sensor_hall' ||
      spec.benchType === 'sensor_ultrasonic' ||
      spec.benchType === 'em_sem' ||
      spec.benchType === 'em_tem' ||
      spec.benchType.startsWith('mech_')
    ) {
      const emptyNetlist = compileBreadboardNetlist({ components: [], wires: [] }, benchRegistry);
      const solution: NonlinearDCSolution = {
        converged: true,
        nrIterations: 0,
        kclMaxResidualA: 0,
        tellegenPowerErrorW: 0,
        nodeVoltages: {},
        branchCurrents: {},
        branchPowers: {},
        supplyStates: {},
        dmmReadings: {},
        islands: [],
        deviceStates: {},
        diagnostics: [],
      };
      return {
        netlist: emptyNetlist,
        solution,
        ch1State: null,
        ch2State: null,
        dmmReading: null,
        activeComponents: [],
        solveMs: performance.now() - t0,
      };
    }
    const activeComponents = buildEngineComponents(components, psu, dmm, optics, fgen, wires);
    const netlist = compileBreadboardNetlist(
      { components: activeComponents, wires },
      benchRegistry,
    );
    const solution = solveNonlinearDC(netlist);
    const solveMs = performance.now() - t0;

    return {
      netlist,
      solution,
      ch1State: solution.supplyStates.PSU_CH1 ?? null,
      ch2State: solution.supplyStates.PSU_CH2 ?? null,
      dmmReading: solution.dmmReadings.DMM1 ?? null,
      activeComponents,
      solveMs,
    };
  }, [spec.benchType, components, psu, dmm, optics, fgen, wires]);

  const solvedTransient = useMemo<TransientSolution | null>(() => {
    const active = spec.hasFgenCro || wires.some((w) => w.from === 'FGEN:SIG+' || w.to === 'FGEN:SIG+');
    if (!active) return null;
    const freq = Math.max(100, fgen.frequencyHz);
    const period = 1 / freq;
    return solveTransient(solvedDc.netlist, {
      dtS: period / 40,
      durationS: period * 3,
      initializeFromDC: true,
    });
  }, [spec.hasFgenCro, wires, fgen.frequencyHz, solvedDc.netlist]);

  // Compute AC-coupled True-RMS DMM readout when dial is in V~ (AC_VOLTS)
  const solved = useMemo<SolvedLabState>(() => {
    if (dmm.mode !== 'AC_VOLTS' || !solvedDc.dmmReading || solvedDc.dmmReading.fuseBlown) {
      return solvedDc;
    }
    let acRms = 0;
    if (solvedTransient && solvedTransient.samples.length > 1) {
      const posTerm = dmm.socket === '10A' ? 'DMM:10A' : 'DMM:VOmA';
      const posNet = solvedDc.netlist.terminalToNet[posTerm];
      const comNet = solvedDc.netlist.terminalToNet['DMM:COM'];
      if (posNet && comNet) {
        const diffs = solvedTransient.samples.map(
          (s) => (s.nodeVoltages[posNet] ?? 0) - (s.nodeVoltages[comNet] ?? 0),
        );
        const mean = diffs.reduce((acc, v) => acc + v, 0) / diffs.length;
        const meanSq = diffs.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / diffs.length;
        const rms = Math.sqrt(meanSq);
        if (rms > 1e-4) acRms = Number(rms.toFixed(4));
      }
    }
    return {
      ...solvedDc,
      dmmReading: {
        ...solvedDc.dmmReading,
        value: acRms,
        unit: 'V',
      },
    };
  }, [solvedDc, solvedTransient, dmm.mode, dmm.socket]);

  const solvedAcRlc = useMemo<ACPhasorSolution | null>(() => {
    if (spec.benchType !== 'ac_rlc') return null;
    return solveACPhasor({
      frequencyHz: acRlc.frequencyHz,
      referenceNode: 'AC:SRC-',
      wires,
      elements: [
        { id: 'VAC', kind: 'ac_voltage_source', pins: ['AC:SRC+', 'AC:SRC-'], rmsV: acRlc.rmsV },
        { id: 'AMM', kind: 'resistor', pins: ['AC:AMM_IN', 'AC:AMM_OUT'], resistanceOhms: 0.05 },
        { id: 'RBOX', kind: 'resistor', pins: ['AC:R_IN', 'AC:R_OUT'], resistanceOhms: acRlc.rOhms },
        { id: 'LBOX', kind: 'inductor', pins: ['AC:L_IN', 'AC:L_OUT'], inductanceH: acRlc.lHenries, seriesResistanceOhms: 0 },
        { id: 'CBOX', kind: 'capacitor', pins: ['AC:C_IN', 'AC:C_OUT'], capacitanceF: acRlc.cFarads },
      ],
    });
  }, [spec.benchType, acRlc, wires]);

  const solvedAcSweep = useMemo<RLCFrequencySweepResult | null>(() => {
    if (spec.benchType !== 'ac_rlc') return null;
    const fRes = 1 / (2 * Math.PI * Math.sqrt(acRlc.lHenries * acRlc.cFarads));
    const freqs = new Set<number>([fRes]);
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      freqs.add(Math.round(150 * Math.pow(6000 / 150, t)));
    }
    const sorted = Array.from(freqs).sort((a, b) => a - b);
    return sweepSeriesRLC({
      rOhms: acRlc.rOhms + 0.05,
      lHenries: acRlc.lHenries,
      cFarads: acRlc.cFarads,
      rmsV: acRlc.rmsV,
      frequenciesHz: sorted,
    });
  }, [spec.benchType, acRlc.rOhms, acRlc.lHenries, acRlc.cFarads, acRlc.rmsV]);

  const solvedThreePhase = useMemo<ThreePhaseResult | null>(() => {
    if (spec.benchType !== 'three_phase') return null;
    const stepOhms = (steps: number) =>
      steps <= 0 ? 1e9 : (threePhase.rOhms * 3) / Math.max(1, Math.min(6, steps));
    return solveThreePhaseSystem({
      frequencyHz: threePhase.frequencyHz,
      connection: threePhase.connection,
      lineVoltageRmsV: threePhase.lineVoltageRmsV,
      neutralConnected: threePhase.neutralConnected,
      openLines: threePhase.openLines,
      wires,
      loads: [
        { resistanceOhms: stepOhms(threePhase.loadSteps[0]) * threePhase.unbalanceFactorR, inductanceH: threePhase.lHenries },
        { resistanceOhms: stepOhms(threePhase.loadSteps[1]), inductanceH: threePhase.lHenries },
        { resistanceOhms: stepOhms(threePhase.loadSteps[2]), inductanceH: threePhase.lHenries },
      ],
    });
  }, [spec.benchType, threePhase, wires]);

  const solvedTransformer = useMemo<TransformerBenchResult | null>(() => {
    if (spec.benchType !== 'transformer') return null;
    const hasPair = (a: TerminalRef, b: TerminalRef) =>
      wires.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a));
    const primaryPatched =
      (hasPair('XF:VAR_P1', 'XF:PRI_H1') && hasPair('XF:VAR_P2', 'XF:PRI_H2')) ||
      (hasPair('XF:VAR_P1', 'XF:PRI_H2') && hasPair('XF:VAR_P2', 'XF:PRI_H1'));
    const secShorted = hasPair('XF:SEC_X1', 'XF:SEC_X2');
    const secLoaded =
      (hasPair('XF:SEC_X1', 'XF:LOAD_A') && hasPair('XF:SEC_X2', 'XF:LOAD_B')) ||
      (hasPair('XF:SEC_X1', 'XF:LOAD_B') && hasPair('XF:SEC_X2', 'XF:LOAD_A'));
    const effectiveMode = secShorted ? 'SC' : secLoaded ? 'LOAD' : 'OC';
    return solveTransformerBench({
      ...transformer,
      mode: effectiveMode,
      primaryPatched,
      secondaryPatched: true,
    });
  }, [spec.benchType, transformer, wires]);

  const solvedDcMachine = useMemo<DCMachineResult | null>(() => {
    if (spec.benchType !== 'dc_machine') return null;
    return solveDCMachine(dcMachine);
  }, [spec.benchType, dcMachine]);

  const solvedCrossCheck = useMemo<BridgeCrossCheckResult | null>(() => {
    if (!spec.hasCrossCheck) return null;
    const getR = (id: string, fallback: number | null): number | null => {
      const c = components.find((item) => item.id === id);
      return c && c.kind === 'resistor' ? c.resistanceOhms : fallback;
    };
    const r1 = getR('R1', 1000) ?? 1000;
    const r2 = getR('R2', 2200) ?? 2200;
    const r3 = getR('R3', 1500) ?? 1500;
    const r4 = getR('R4', 1000) ?? 1000;
    const rl = getR('RL', null);
    const vsV = solved.ch1State?.terminalVoltageV ?? (psu.ch1.powerOn ? psu.ch1.coarseV + psu.ch1.fineV : 0);
    return solveBridgeCrossCheck({ vsV, r1Ohms: r1, r2Ohms: r2, r3Ohms: r3, r4Ohms: r4, rlOhms: rl });
  }, [spec.hasCrossCheck, components, psu.ch1, solved.ch1State]);

  // Latch real blown fuse conditions back into instrument state until replaced/reset
  useEffect(() => {
    if (solved.dmmReading?.fuseBlown && !dmm.fuseBlown) {
      setDmm((prev) => (prev.fuseBlown ? prev : { ...prev, fuseBlown: true }));
    }
    const ch1Blown = solved.ch1State?.fuseBlown ?? false;
    const ch2Blown = solved.ch2State?.fuseBlown ?? false;
    if ((ch1Blown && !psu.ch1.fuseBlown) || (ch2Blown && !psu.ch2.fuseBlown)) {
      setPsu((prev) => ({
        ch1: ch1Blown ? { ...prev.ch1, fuseBlown: true } : prev.ch1,
        ch2: ch2Blown ? { ...prev.ch2, fuseBlown: true } : prev.ch2,
      }));
    }
  }, [solved, dmm.fuseBlown, psu.ch1.fuseBlown, psu.ch2.fuseBlown]);

  const guidedProgress = useMemo<GuidedStepStatus[]>(() => {
    return spec.guidedSteps.map((step) => {
      const reqs = step.requiredWires ?? [];
      const completed = reqs.every(([a, b]) => {
        const netA = solved.netlist.terminalToNet[a];
        const netB = solved.netlist.terminalToNet[b];
        return netA !== undefined && netB !== undefined && netA === netB;
      });
      return { id: step.id, title: step.title, detail: step.detail, completed };
    });
  }, [spec, solved.netlist.terminalToNet]);

  const topologyMatchesTarget = useMemo(() => {
    if (spec.id === 'FREESTYLE') return true;
    if (spec.benchType === 'ac_rlc') {
      return (solvedAcRlc?.branchCurrents.AMM?.mag ?? 0) >= 1e-4;
    }
    if (spec.benchType === 'transformer') {
      const hasPair = (a: TerminalRef, b: TerminalRef) =>
        wires.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a));
      const priOk =
        (hasPair('XF:VAR_P1', 'XF:PRI_H1') && hasPair('XF:VAR_P2', 'XF:PRI_H2')) ||
        (hasPair('XF:VAR_P1', 'XF:PRI_H2') && hasPair('XF:VAR_P2', 'XF:PRI_H1'));
      const secOk =
        transformer.mode === 'OC'
          ? true
          : transformer.mode === 'SC'
            ? hasPair('XF:SEC_X1', 'XF:SEC_X2')
            : hasPair('XF:SEC_X1', 'XF:LOAD_A') && hasPair('XF:SEC_X2', 'XF:LOAD_B');
      return priOk && secOk;
    }
    if (spec.benchType === 'dc_machine') {
      return !dcMachine.fieldOpenFault;
    }
    if (
      spec.benchType === 'optics_microscope' ||
      spec.benchType === 'optics_laser' ||
      spec.benchType === 'optics_planck' ||
      spec.benchType === 'sensor_pt100' ||
      spec.benchType === 'sensor_hall' ||
      spec.benchType === 'sensor_ultrasonic' ||
      spec.benchType === 'em_sem' ||
      spec.benchType === 'em_tem' ||
      spec.benchType.startsWith('mech_')
    ) {
      return true;
    }
    const targetComps = buildEngineComponents(
      spec.components,
      spec.initialPsu,
      spec.initialDmm,
      spec.initialOptics,
      spec.initialFgen,
      spec.assistedWires,
    );
    const targetNetlist = compileBreadboardNetlist(
      { components: targetComps, wires: spec.assistedWires },
      benchRegistry,
    );
    const res = areTopologiesEquivalent(solved.netlist, targetNetlist, { checkValues: false });
    return res.equivalent;
  }, [spec, solved.netlist, solvedAcRlc, transformer.mode, dcMachine.fieldOpenFault, wires]);

  const loadPreset = (
    targetId: ExperimentId,
    targetMode: LabMode,
    overrideSpecs?: Record<string, ExperimentSpec>,
  ) => {
    const src = overrideSpecs ?? specs;
    const nextSpec = Object.hasOwn(src, targetId) ? src[targetId] : EXPERIMENTS['AP-07'];
    setExperimentId(nextSpec.id);
    setModeState(targetMode);
    setActiveCamera(nextSpec.defaultCamera);
    setPsu(structuredClone(nextSpec.initialPsu));
    setPsuHvUnlocked(nextSpec.initialPsu.ch1.coarseV > 30 || nextSpec.initialPsu.ch2.coarseV > 30);
    setDmm(structuredClone(nextSpec.initialDmm));
    setOptics(structuredClone(nextSpec.initialOptics));
    setFgen(structuredClone(nextSpec.initialFgen));
    setAcRlc(structuredClone(nextSpec.initialAcRlc));
    setThreePhase(structuredClone(nextSpec.initialThreePhase));
    setTransformer(structuredClone(nextSpec.initialTransformer));
    setDcMachine(structuredClone(nextSpec.initialDcMachine));
    setMicroscope(structuredClone(nextSpec.initialMicroscope));
    setLaser(structuredClone(nextSpec.initialLaser));
    setPlanck(structuredClone(nextSpec.initialPlanck));
    setPt100(structuredClone(nextSpec.initialPt100));
    setHall(structuredClone(nextSpec.initialHall));
    setUltrasonic(structuredClone(nextSpec.initialUltrasonic));
    setElectronScope(structuredClone(nextSpec.initialElectronScope));
    setMechForceRig(structuredClone(nextSpec.initialMechForceRig));
    setMechBellCrank(structuredClone(nextSpec.initialMechBellCrank));
    setMechJibCrane(structuredClone(nextSpec.initialMechJibCrane));
    setMechBeam(structuredClone(nextSpec.initialMechBeam));
    setMechFriction(structuredClone(nextSpec.initialMechFriction));
    setMechRestitution(structuredClone(nextSpec.initialMechRestitution));
    setMechRobot(structuredClone(nextSpec.initialMechRobot));
    setMechCodeVector(structuredClone(nextSpec.initialMechCodeVector));
    setMechCodeBeam(structuredClone(nextSpec.initialMechCodeBeam));
    setComponents(cloneComponents(nextSpec.components));
    setWires(targetMode === 'guided' ? [] : structuredClone(nextSpec.assistedWires));
    setSelectedHole(null);
    setSelectedComponentId(null);
    setPlacingPart(null);
    setHoveredId(null);
    setObservations([]);
    setResetCount((c) => c + 1);
  };

  const selectExperiment = (id: ExperimentId, nextMode?: LabMode) => {
    loadPreset(id, nextMode ?? (id === 'FREESTYLE' ? 'freestyle' : mode));
  };

  const togglePresenterMode = () => {
    setPresenterMode((prev) => !prev);
  };

  const importCommunityExperiment = (
    rawJson: string,
  ): { ok: true; id: string; warnings: string[] } | { ok: false; errors: string[] } => {
    const validation = validateCommunityPreset(rawJson);
    if (!validation.ok) {
      return { ok: false, errors: validation.errors };
    }
    const nextSpec = experimentFromPreset(validation.preset, validation.metadata);
    const nextCustom = { ...customSpecsRef.current, [validation.preset.id]: nextSpec };
    customSpecsRef.current = nextCustom;
    setCustomSpecs((prev) => ({ ...prev, [validation.preset.id]: nextSpec }));
    setShareHashError(null);
    const mergedSpecs = { ...EXPERIMENTS, ...nextCustom };
    loadPreset(validation.preset.id, validation.preset.id === 'FREESTYLE' ? 'freestyle' : 'assisted', mergedSpecs);
    return { ok: true, id: validation.preset.id, warnings: validation.warnings };
  };

  const exportCurrentExperimentJson = (): string => {
    const activeVarLoad =
      spec.variableLoadId && components.some((c) => c.id === spec.variableLoadId)
        ? spec.variableLoadId
        : undefined;
    const activeColorTarget =
      spec.colorCodeTargetId && components.some((c) => c.id === spec.colorCodeTargetId)
        ? spec.colorCodeTargetId
        : undefined;
    return exportPresetToJson(
      {
        ...(spec as unknown as PracticalBenchPreset),
        id: spec.id as PracticalBenchId,
        variableLoadId: activeVarLoad,
        colorCodeTargetId: activeColorTarget,
        components: cloneComponents(components),
        assistedWires: structuredClone(wires),
        initialCh1V: Number((psu.ch1.coarseV + psu.ch1.fineV).toFixed(2)),
        initialCh1PowerOn: psu.ch1.powerOn,
        initialCh2V: Number((psu.ch2.coarseV + psu.ch2.fineV).toFixed(2)),
        ch2PowerOn: psu.ch2.powerOn,
        initialDmmMode: dmm.mode,
        initialOptics: structuredClone(optics),
        initialFgen: structuredClone(fgen),
        initialAcRlc: structuredClone(acRlc),
        initialThreePhase: structuredClone(threePhase),
        initialTransformer: structuredClone(transformer),
        initialDcMachine: structuredClone(dcMachine),
        initialMicroscope: structuredClone(microscope),
        initialLaser: structuredClone(laser),
        initialPlanck: structuredClone(planck),
        initialPt100: structuredClone(pt100),
        initialHall: structuredClone(hall),
        initialUltrasonic: structuredClone(ultrasonic),
        initialElectronScope: structuredClone(electronScope),
        initialMechForceRig: structuredClone(mechForceRig),
        initialMechBellCrank: structuredClone(mechBellCrank),
        initialMechJibCrane: structuredClone(mechJibCrane),
        initialMechBeam: structuredClone(mechBeam),
        initialMechFriction: structuredClone(mechFriction),
        initialMechRestitution: structuredClone(mechRestitution),
        initialMechRobot: structuredClone(mechRobot),
        initialMechCodeVector: structuredClone(mechCodeVector),
        initialMechCodeBeam: structuredClone(mechCodeBeam),
      },
      {
        manualTitle: spec.manualTitle,
        videoUrl: spec.videoUrl,
        videoTitle: spec.videoTitle,
      },
    );
  };

  const buildShareUrl = (): string => {
    const jsonStr = exportCurrentExperimentJson();
    const hash = encodePresetShareHash(jsonStr);
    if (typeof window === 'undefined') return hash;
    const base =
      window.location.protocol === 'file:'
        ? window.location.href.split('#')[0]
        : `${window.location.origin}${window.location.pathname}`;
    return `${base}${hash}`;
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hydrateFromHash = () => {
      if (!window.location.hash.startsWith('#preset=')) return;
      const decoded = decodePresetShareHash(window.location.hash);
      if (!decoded) {
        setShareHashError('Shared #preset URL could not be decoded (corrupt or oversized payload).');
        return;
      }
      const res = importCommunityExperiment(decoded);
      if (!res.ok) {
        setShareHashError(`Shared #preset rejected: ${res.errors[0] ?? 'schema validation failed'}`);
      }
    };
    hydrateFromHash();
    window.addEventListener('hashchange', hydrateFromHash);
    return () => window.removeEventListener('hashchange', hydrateFromHash);
    // Handler intentionally delegates via ref-backed customSpecsRef across mount lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setMode = (nextMode: LabMode) => {
    setModeState(nextMode);
    if (nextMode === 'guided') {
      setWires([]);
      setSelectedHole(null);
    } else if (nextMode === 'assisted') {
      setWires(
        spec.benchType === 'three_phase' && spec.id === 'BEEE-06'
          ? makeThreePhaseWires(threePhase.connection, threePhase.neutralConnected)
          : spec.benchType === 'transformer' && spec.id === 'BEEE-07'
            ? makeTransformerWires(transformer.mode)
            : structuredClone(spec.assistedWires),
      );
      setComponents(cloneComponents(spec.components));
      setSelectedHole(null);
    }
  };

  const resetBench = () => {
    loadPreset(experimentId, mode);
  };

  const updatePsuChannel = (ch: 'ch1' | 'ch2', patch: Partial<PsuChannelConfig>) => {
    setPsu((prev) => ({
      ...prev,
      [ch]: { ...prev[ch], ...patch },
    }));
  };

  const resetPsuFuse = (ch: 'ch1' | 'ch2') => {
    setPsu((prev) => ({
      ...prev,
      [ch]: { ...prev[ch], fuseBlown: false },
    }));
  };

  const updateDmm = (patch: Partial<DmmConfig>) => {
    setDmm((prev) => {
      if (patch.socket && patch.socket !== prev.socket) {
        const oldTerm = prev.socket === '10A' ? 'DMM:10A' : 'DMM:VOmA';
        const newTerm = patch.socket === '10A' ? 'DMM:10A' : 'DMM:VOmA';
        setWires((curr) =>
          curr.map((w) => ({
            ...w,
            from: w.from === oldTerm ? newTerm : w.from,
            to: w.to === oldTerm ? newTerm : w.to,
          })),
        );
      }
      return { ...prev, ...patch };
    });
  };

  const resetDmmFuse = () => {
    setDmm((prev) => ({ ...prev, fuseBlown: false }));
  };

  const updateOptics = (patch: Partial<OpticalConfig>) => {
    setOptics((prev) => ({ ...prev, ...patch }));
  };

  const updateFgen = (patch: Partial<FgenConfig>) => {
    setFgen((prev) => ({ ...prev, ...patch }));
  };

  const updateAcRlc = (patch: Partial<AcRlcConfig>) => {
    setAcRlc((prev) => ({ ...prev, ...patch }));
  };

  const updateThreePhase = (patch: Partial<ThreePhaseConfig>) => {
    const next = { ...threePhase, ...patch };
    setThreePhase(next);
    if (
      spec.benchType === 'three_phase' &&
      mode !== 'guided' &&
      (patch.neutralConnected !== undefined || patch.connection !== undefined)
    ) {
      setWires(makeThreePhaseWires(next.connection, next.neutralConnected));
    }
  };

  const setThreePhaseConnection = (conn: 'STAR' | 'DELTA') => {
    updateThreePhase({ connection: conn });
  };

  const updateTransformer = (patch: Partial<TransformerConfig>) => {
    const next = { ...transformer, ...patch };
    setTransformer(next);
    if (spec.benchType === 'transformer' && mode !== 'guided' && patch.mode !== undefined) {
      setWires(makeTransformerWires(next.mode));
    }
  };

  const setTransformerMode = (xfMode: TransformerConfig['mode']) => {
    const suggestedV = xfMode === 'SC' ? 15 : 230;
    updateTransformer({ mode: xfMode, variacVoltageV: suggestedV });
  };

  const updateDcMachine = (patch: Partial<DcMachineConfig>) => {
    setDcMachine((prev) => ({ ...prev, ...patch }));
  };

  const updateMicroscope = (patch: Partial<OpticsMicroscopeConfig>) => {
    setMicroscope((prev) => ({ ...prev, ...patch }));
  };

  const updateLaser = (patch: Partial<OpticsLaserConfig>) => {
    setLaser((prev) => ({ ...prev, ...patch }));
  };

  const updatePlanck = (patch: Partial<OpticsPlanckConfig>) => {
    setPlanck((prev) => ({ ...prev, ...patch }));
  };

  const updatePt100 = (patch: Partial<Pt100Config>) => {
    setPt100((prev) => ({ ...prev, ...patch }));
  };

  const updateHall = (patch: Partial<HallEffectConfig>) => {
    setHall((prev) => ({ ...prev, ...patch }));
  };

  const updateMechForceRig = (patch: Partial<MechForceRigConfig>) => {
    setMechForceRig((prev) => ({ ...prev, ...patch }));
  };

  const updateMechBellCrank = (patch: Partial<MechBellCrankConfig>) => {
    setMechBellCrank((prev) => ({ ...prev, ...patch }));
  };

  const updateMechJibCrane = (patch: Partial<MechJibCraneConfig>) => {
    setMechJibCrane((prev) => ({ ...prev, ...patch }));
  };

  const updateMechBeam = (patch: Partial<MechBeamConfig>) => {
    setMechBeam((prev) => ({ ...prev, ...patch }));
  };

  const updateMechFriction = (patch: Partial<MechFrictionConfig>) => {
    setMechFriction((prev) => ({ ...prev, ...patch }));
  };

  const updateMechRestitution = (patch: Partial<MechRestitutionConfig>) => {
    setMechRestitution((prev) => ({ ...prev, ...patch }));
  };

  const updateMechRobot = (patch: Partial<MechRobotConfig>) => {
    setMechRobot((prev) => ({ ...prev, ...patch }));
  };

  const updateMechCodeVector = (patch: Partial<MechCodeVectorConfig>) => {
    setMechCodeVector((prev) => ({ ...prev, ...patch }));
  };

  const updateMechCodeBeam = (patch: Partial<MechCodeBeamConfig>) => {
    setMechCodeBeam((prev) => ({ ...prev, ...patch }));
  };

  const updateUltrasonic = (patch: Partial<UltrasonicConfig>) => {
    setUltrasonic((prev) => ({ ...prev, ...patch }));
  };

  const updateElectronScope = (patch: Partial<ElectronScopeConfig>) => {
    setElectronScope((prev) => ({ ...prev, ...patch }));
  };

  const installFilterLens = (filterId: WavelengthFilterId) => {
    setOptics((prev) => ({ ...prev, lensInstalled: true, filterId }));
  };

  const removeFilterLens = () => {
    setOptics((prev) => ({ ...prev, lensInstalled: false }));
  };

  const addWire = (from: TerminalRef, to: TerminalRef, color = '#3fe4ff') => {
    if (from === to) return;
    setWires((prev) => {
      const exists = prev.some(
        (w) => (w.from === from && w.to === to) || (w.from === to && w.to === from),
      );
      if (exists) return prev;
      wireSeqRef.current += 1;
      return [...prev, { id: `w-u-${wireSeqRef.current}`, from, to, color }];
    });
  };

  const removeWire = (wireId: string) => {
    setWires((prev) => prev.filter((w) => w.id !== wireId));
  };

  const setVariableLoadOhms = (ohms: number) => {
    const loadId = spec.variableLoadId;
    if (!loadId) return;
    const clamped = Math.max(50, Math.min(10000, Math.round(ohms)));
    setComponents((prev) =>
      prev.map((c) =>
        c.id === loadId && c.kind === 'resistor' ? { ...c, resistanceOhms: clamped } : c,
      ),
    );
  };

  const addComponent = (comp: CircuitComponent) => {
    setComponents((prev) => [...prev, comp]);
    setSelectedComponentId(comp.id);
  };

  const makePlacedComponent = (
    draft: PlacingPartDraft,
    pins: TerminalRef[],
  ): CircuitComponent => {
    compSeqRef.current += 1;
    const prefixMap: Record<PlacingPartDraft['kind'], string> = {
      resistor: 'R',
      capacitor: 'C',
      inductor: 'L',
      diode: 'D',
      zener: 'DZ',
      bjt_npn: 'Q',
      mosfet_n: 'M',
      switch: 'SW',
    };
    const id = `${prefixMap[draft.kind]}${compSeqRef.current}`;
    const cleanVal = (fallback: number) =>
      Number.isFinite(draft.value) && draft.value > 0 ? draft.value : fallback;
    switch (draft.kind) {
      case 'resistor':
        return { id, kind: 'resistor', pins: [pins[0], pins[1]], resistanceOhms: Math.max(1, cleanVal(1000)) };
      case 'capacitor':
        return { id, kind: 'capacitor', pins: [pins[0], pins[1]], capacitanceF: Math.max(1e-12, cleanVal(1) * 1e-6) };
      case 'inductor':
        return { id, kind: 'inductor', pins: [pins[0], pins[1]], inductanceH: Math.max(1e-9, cleanVal(10) * 1e-3) };
      case 'diode':
        return { id, kind: 'diode', pins: [pins[0], pins[1]] };
      case 'zener':
        return { id, kind: 'zener', pins: [pins[0], pins[1]], zenerVoltageV: Math.max(1.8, cleanVal(5.1)), zenerResistanceOhms: 5 };
      case 'bjt_npn':
        return { id, kind: 'bjt_npn', pins: [pins[0], pins[1], pins[2]], betaF: 100 };
      case 'mosfet_n':
        return { id, kind: 'mosfet_n', pins: [pins[0], pins[1], pins[2]], thresholdV: 1.5, kN: 0.02 };
      case 'switch':
        return { id, kind: 'switch', pins: [pins[0], pins[1]], closed: true };
    }
  };

  const startPlacingPart = (draft: Omit<PlacingPartDraft, 'pinsPicked'> | null) => {
    setSelectedHole(null);
    setPlacingPart(draft ? { ...draft, pinsPicked: [] } : null);
  };

  const pickHoleForPlacing = (hole: TerminalRef): boolean => {
    if (!placingPart) return false;
    if (placingPart.pinsPicked.includes(hole)) {
      if (placingPart.notice) setPlacingPart({ ...placingPart, notice: undefined });
      return true;
    }

    const parseMatrix = (ref: string) => {
      const m = ref.trim().toUpperCase().match(/^([A-J])(\d{1,3})$/);
      return m ? { topHalf: m[1] <= 'E', col: Number(m[2]) } : null;
    };

    const curHole = parseMatrix(hole);
    if (!curHole) {
      setPlacingPart({
        ...placingPart,
        notice: 'Leads fit matrix holes (A–J) — use a jumper wire to connect to power/GND rails',
      });
      return true;
    }

    if (placingPart.pinsPicked.length > 0) {
      const firstHole = parseMatrix(placingPart.pinsPicked[0]);
      if (firstHole) {
        if (firstHole.topHalf !== curHole.topHalf) {
          setPlacingPart({
            ...placingPart,
            notice: 'Pick same half-board (A–E or F–J); bridge across DIP trench with a jumper',
          });
          return true;
        }
        const exceedsSpan = placingPart.pinsPicked.some((p) => {
          const prev = parseMatrix(p);
          return prev !== null && Math.abs(curHole.col - prev.col) > 6;
        });
        if (exceedsSpan) {
          setPlacingPart({
            ...placingPart,
            notice: 'Lead span max 6 holes (e.g. 5 holes); use jumper wires for longer spans',
          });
          return true;
        }
      }
    }

    const needed = placingPart.kind === 'bjt_npn' || placingPart.kind === 'mosfet_n' ? 3 : 2;
    const nextPins = [...placingPart.pinsPicked, hole];
    if (nextPins.length >= needed) {
      addComponent(makePlacedComponent(placingPart, nextPins));
      setPlacingPart(null);
    } else {
      setPlacingPart({ ...placingPart, pinsPicked: nextPins, notice: undefined });
    }
    return true;
  };

  const updateComponentValue = (compId: string, nextValue: number) => {
    if (!Number.isFinite(nextValue) || nextValue <= 0) return;
    setComponents((prev) =>
      prev.map((c) => {
        if (c.id !== compId) return c;
        if (c.kind === 'resistor') return { ...c, resistanceOhms: nextValue };
        if (c.kind === 'capacitor') return { ...c, capacitanceF: nextValue * 1e-6 };
        if (c.kind === 'inductor') return { ...c, inductanceH: nextValue * 1e-3 };
        if (c.kind === 'zener') return { ...c, zenerVoltageV: Math.max(1.8, nextValue) };
        return c;
      }),
    );
  };

  const toggleSwitchComponent = (compId: string) => {
    setComponents((prev) =>
      prev.map((c) => (c.id === compId && c.kind === 'switch' ? { ...c, closed: !c.closed } : c)),
    );
  };

  const removeComponent = (compId: string) => {
    setComponents((prev) => prev.filter((c) => c.id !== compId));
    setSelectedComponentId((curr) => (curr === compId ? null : curr));
  };

  const toggleComponentPresent = (compId: string) => {
    setComponents((prev) => {
      const exists = prev.some((c) => c.id === compId);
      if (exists) {
        return prev.filter((c) => c.id !== compId);
      }
      const orig = spec.components.find((c) => c.id === compId);
      return orig ? [...prev, structuredClone(orig)] : prev;
    });
  };

  const recordTrial = (patch: Partial<Omit<ObservationRow, 'id' | 'timestamp' | 'experimentId'>>) => {
    const row: ObservationRow = {
      id: rowSeqRef.current++,
      timestamp: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      experimentId,
      psuCh1V: patch.psuCh1V ?? 0,
      psuCh2V: patch.psuCh2V ?? 0,
      dmmMode: patch.dmmMode ?? dmm.mode,
      dmmValue: patch.dmmValue ?? 0,
      dmmUnit: patch.dmmUnit ?? 'mm',
      wavelengthLabel: patch.wavelengthLabel ?? '-',
      loadOhms: patch.loadOhms ?? null,
      loadPowerMw: patch.loadPowerMw ?? null,
      frequencyHz: patch.frequencyHz ?? null,
    };
    setObservations((prev) => [...prev, row]);
  };

  const recordObservation = () => {
    if (spec.benchType === 'optics_microscope') {
      if (microscope.mode === 'wedge') {
        recordTrial({
          psuCh1V: observations.length + 1,
          dmmValue: Number(microscope.carriageMm.toFixed(2)),
          dmmUnit: 'mm',
          wavelengthLabel: `${microscope.medium} · x=${microscope.carriageMm.toFixed(2)}mm`,
        });
      } else {
        recordTrial({
          psuCh1V: observations.length + 1,
          dmmValue: Number(microscope.carriageMm.toFixed(2)),
          dmmUnit: 'mm',
          wavelengthLabel: `${microscope.medium} · pos=${microscope.carriageMm.toFixed(2)}mm`,
        });
      }
      return;
    }
    if (spec.benchType === 'optics_laser') {
      if (laser.mode === 'diffraction') {
        const diff = solveDiffractionGrating({
          wavelengthNm: laser.wavelengthNm,
          linesPerMm: laser.linesPerMm,
          screenDistanceCm: laser.screenDistanceCm,
        });
        const firstOrder = diff.orders.find((o) => o.orderM === 1);
        recordTrial({
          psuCh1V: laser.screenDistanceCm,
          dmmValue: Number((firstOrder?.screenYCm ?? 0).toFixed(2)),
          dmmUnit: 'cm',
          wavelengthLabel: `${laser.wavelengthNm}nm · ${laser.linesPerMm} l/mm`,
        });
      } else {
        const fibre = solveOpticalFibreNA({
          n1Core: laser.n1Core,
          n2Cladding: laser.n2Cladding,
          screenDistanceMm: laser.fibreScreenMm,
        });
        recordTrial({
          psuCh1V: laser.fibreScreenMm,
          dmmValue: Number(fibre.spotDiameterMm.toFixed(2)),
          dmmUnit: 'mm',
          wavelengthLabel: `NA=${fibre.measuredNA.toFixed(3)} · θ=${fibre.acceptanceAngleDeg.toFixed(1)}°`,
        });
      }
      return;
    }
    if (spec.benchType === 'optics_planck') {
      const plk = solvePlanckPhotocell({
        wavelengthNm: planck.wavelengthNm,
        retardingVoltsV: planck.retardingVoltsV,
        intensityMwCm2: planck.intensityMwCm2,
        powerOn: planck.powerOn,
        voltageDirection: planck.voltageDirection,
        lampIntensityPct: planck.lampIntensityPct,
        distanceCm: planck.distanceCm,
        filterInstalled: planck.filterInstalled,
        currentMultiplier: planck.currentMultiplier,
      });
      if (!plk.isNullPoint) return;
      const freq1e14 = SPEED_OF_LIGHT_M_S / (planck.wavelengthNm * 1e-9) / 1e14;
      recordTrial({
        psuCh1V: Number(freq1e14.toFixed(2)),
        dmmValue: Number(planck.retardingVoltsV.toFixed(2)),
        dmmUnit: 'V',
        wavelengthLabel: `${planck.wavelengthNm}nm (${plk.isNullPoint ? 'NULL' : `${plk.photocurrentUa.toFixed(3)}uA`})`,
      });
      return;
    }
    if (spec.benchType === 'sensor_pt100') {
      const s = solvePt100({
        bathTempC: pt100.bathTempC,
        twoWireLeadOhms: pt100.twoWireFault ? 1.5 : 0,
        bridgeBalanceOhms: pt100.bridgeBalanceOhms,
      });
      recordTrial({
        psuCh1V: Number(pt100.bathTempC.toFixed(1)),
        dmmValue: Number(s.measuredResistanceOhms.toFixed(3)),
        dmmUnit: 'Ω',
        wavelengthLabel: pt100.twoWireFault ? '2-Wire Lead' : '3-Wire Comp',
      });
      return;
    }
    if (spec.benchType === 'sensor_hall') {
      const h = solveHallEffect({
        sampleId: hall.sampleId,
        coilCurrentA: hall.coilCurrentA,
        sampleCurrentMa: hall.sampleCurrentMa,
        probeOffsetMm: hall.probeOffsetMm,
      });
      recordTrial({
        psuCh1V: Number(h.effectiveFieldGauss.toFixed(0)),
        dmmValue: Number(h.hallVoltageMv.toFixed(3)),
        dmmUnit: 'mV',
        wavelengthLabel: `${h.sample.carrierType} (${hall.coilCurrentA.toFixed(1)}A)`,
      });
      return;
    }
    if (spec.benchType === 'sensor_ultrasonic') {
      const u = solveUltrasonic({
        reflectorCm: ultrasonic.reflectorCm,
        ambientTempC: ultrasonic.ambientTempC,
        carrierKhz: ultrasonic.carrierKhz,
        reflectorAngleDeg: ultrasonic.reflectorAngleDeg,
      });
      if (!u.echoDetected) return;
      recordTrial({
        psuCh1V: Number(u.tofUs.toFixed(1)),
        dmmValue: Number((2 * ultrasonic.reflectorCm).toFixed(1)),
        dmmUnit: 'cm',
        wavelengthLabel: `d=${ultrasonic.reflectorCm.toFixed(1)}cm · ${ultrasonic.ambientTempC}°C`,
      });
      return;
    }
    if (spec.benchType === 'em_sem' || spec.benchType === 'em_tem') {
      const em = solveElectronMicroscope(electronScope);
      if (spec.benchType === 'em_tem') {
        recordTrial({
          psuCh1V: electronScope.cameraLengthMm,
          dmmValue: Number((em.saedRings[0]?.radiusMm ?? 0).toFixed(3)),
          dmmUnit: 'mm',
          wavelengthLabel: `${electronScope.specimenId} · ${electronScope.temMode} · ${electronScope.beamKv}kV`,
        });
      } else {
        recordTrial({
          psuCh1V: electronScope.objectiveFocusPct,
          dmmValue: Number(em.effResolutionNm.toFixed(2)),
          dmmUnit: 'nm',
          wavelengthLabel: `${electronScope.specimenId} · ${electronScope.detectorMode} · ${electronScope.beamKv}kV`,
        });
      }
      return;
    }
    if (
      spec.benchType === 'mech_force_table' ||
      spec.benchType === 'mech_force_board' ||
      spec.benchType === 'mech_nonconcurrent'
    ) {
      const sys = solveCoplanarSystem(mechForceRig.forces);
      if (mechForceRig.variant === 'lami' && mechForceRig.forces.length === 3) {
        const lami = solveLamiTheorem({
          forces: [mechForceRig.forces[0], mechForceRig.forces[1], mechForceRig.forces[2]],
        });
        recordTrial({
          psuCh1V: mechForceRig.forces[0]?.magnitudeN ?? 0,
          dmmValue: Number(lami.meanRatioN.toFixed(2)),
          dmmUnit: 'N',
          wavelengthLabel: `${lami.isBalanced ? 'Balanced' : 'Unbalanced'} (Δ=${(lami.maxRelativeDeviation * 100).toFixed(1)}%)`,
        });
      } else if (mechForceRig.variant === 'nonconcurrent') {
        recordTrial({
          psuCh1V: mechForceRig.forces[2]?.magnitudeN ?? 0,
          dmmValue: Number(Math.abs(sys.sumMomentOriginNm).toFixed(3)),
          dmmUnit: 'N·m',
          wavelengthLabel: `ΣFx=${sys.sumFxN.toFixed(1)} ΣFy=${sys.sumFyN.toFixed(1)}`,
        });
      } else {
        const fRef =
          mechForceRig.variant === 'concurrent'
            ? mechForceRig.forces[0]?.magnitudeN ?? 0
            : mechForceRig.forces[mechForceRig.forces.length - 1]?.magnitudeN ?? 0;
        recordTrial({
          psuCh1V: Number(fRef.toFixed(2)),
          dmmValue: Number(sys.resultantN.toFixed(3)),
          dmmUnit: 'N',
          wavelengthLabel: sys.inEquilibrium ? 'Closed Polygon' : `Gap=${sys.resultantN.toFixed(2)}N`,
        });
      }
      return;
    }
    if (spec.benchType === 'mech_bell_crank') {
      const bc = solveBellCrankLever({
        loads: mechBellCrank.loads,
        springArmLengthM: mechBellCrank.springArmLengthM,
        springTensionN: mechBellCrank.springTensionN,
        leverAngleDeg: mechBellCrank.leverAngleDeg,
      });
      recordTrial({
        psuCh1V: Number(bc.loadMomentNm.toFixed(2)),
        dmmValue: Number(mechBellCrank.springTensionN.toFixed(2)),
        dmmUnit: 'N',
        wavelengthLabel: bc.isBalanced ? 'Level (Balanced)' : `Tilt ${bc.tiltDeg.toFixed(1)}°`,
      });
      return;
    }
    if (spec.benchType === 'mech_jib_crane') {
      const jc = solveJibCrane(mechJibCrane);
      recordTrial({
        psuCh1V: mechJibCrane.loadN,
        dmmValue: Number(jc.jibCompressionN.toFixed(2)),
        dmmUnit: 'N',
        wavelengthLabel: `Tie T=${jc.tieTensionN.toFixed(1)}N`,
      });
      return;
    }
    if (spec.benchType === 'mech_beam') {
      const isCant = mechBeam.supportStyle === 'cantilever';
      const supports = isCant
        ? [{ id: 'W', kind: 'fixed' as const, xM: 0 }]
        : [
            { id: 'A', kind: 'hinge' as const, xM: mechBeam.supportAXM },
            { id: 'B', kind: 'roller' as const, xM: mechBeam.supportBXM },
          ];
      const loads: BeamLoadInput[] = mechBeam.pointLoads.map((p) => ({
        id: p.id,
        kind: 'point',
        magnitudeN: p.magnitudeN,
        xM: p.xM,
        angleDeg: p.angleDeg,
      }));
      if (mechBeam.udlEnabled) {
        loads.push({
          kind: 'distributed',
          startXM: mechBeam.udlStartM,
          endXM: mechBeam.udlEndM,
          startIntensityNpm: mechBeam.udlStartNpm,
          endIntensityNpm: mechBeam.udlEndNpm,
        });
      }
      if (Math.abs(mechBeam.appliedMomentNm) > 1e-6) {
        loads.push({ kind: 'moment', momentNm: mechBeam.appliedMomentNm, xM: mechBeam.appliedMomentXM });
      }
      const sol = solveBeamReactions(mechBeam.lengthM, supports, loads);
      const val = isCant ? sol.supports[0]?.ryN ?? 0 : sol.supports[1]?.ryN ?? 0;
      recordTrial({
        psuCh1V: mechBeam.pointLoads[0]?.xM ?? 0,
        dmmValue: Number(val.toFixed(2)),
        dmmUnit: 'N',
        wavelengthLabel: isCant ? `M_wall=${(sol.supports[0]?.momentNm ?? 0).toFixed(1)}N·m` : `R_A=${(sol.supports[0]?.ryN ?? 0).toFixed(1)}N`,
      });
      return;
    }
    if (spec.benchType === 'mech_friction') {
      const fr = solveInclinedFriction(mechFriction);
      recordTrial({
        psuCh1V: mechFriction.inclineDeg,
        dmmValue: Number(Math.abs(fr.accelerationMps2).toFixed(3)),
        dmmUnit: 'm/s²',
        wavelengthLabel: `${mechFriction.surfaceId} · ${fr.motionState}`,
      });
      return;
    }
    if (spec.benchType === 'mech_restitution') {
      if (mechRestitution.mode === 'drop') {
        const dr = solveRestitutionDrop({
          materialId: mechRestitution.materialId,
          restitutionE: mechRestitution.restitutionE,
          dropHeightM: mechRestitution.dropHeightM,
          bounceCount: 3,
        });
        recordTrial({
          psuCh1V: mechRestitution.dropHeightM,
          dmmValue: Number(dr.firstReboundHeightM.toFixed(3)),
          dmmUnit: 'm',
          wavelengthLabel: `${mechRestitution.materialId} · e=${dr.restitutionE.toFixed(2)}`,
        });
      } else {
        const col = solveDirectCollision({
          m1Kg: mechRestitution.m1Kg,
          u1Mps: mechRestitution.u1Mps,
          m2Kg: mechRestitution.m2Kg,
          u2Mps: mechRestitution.u2Mps,
          restitutionE: mechRestitution.restitutionE,
        });
        recordTrial({
          psuCh1V: mechRestitution.u1Mps,
          dmmValue: Number(col.v2Mps.toFixed(3)),
          dmmUnit: 'm/s',
          wavelengthLabel: `v1=${col.v1Mps.toFixed(2)} e=${mechRestitution.restitutionE.toFixed(2)}`,
        });
      }
      return;
    }
    if (spec.benchType === 'mech_robot_dh') {
      const fk = solveForwardKinematics(mechRobot.rows);
      const q0 = mechRobot.rows[0]?.jointType === 'R' ? mechRobot.rows[0].thetaDeg : (mechRobot.rows[0]?.dM ?? 0);
      const rMag = Math.hypot(...fk.endEffectorPos);
      recordTrial({
        psuCh1V: Number(q0.toFixed(2)),
        dmmValue: Number(rMag.toFixed(3)),
        dmmUnit: 'm',
        wavelengthLabel: `${mechRobot.presetId} EE=(${fk.endEffectorPos.map((v) => v.toFixed(2)).join(',')})`,
      });
      return;
    }
    if (spec.benchType === 'mech_code_vector') {
      const pv = evaluateVectorAlgorithmParity(mechCodeVector.forces, mechCodeVector);
      recordTrial({
        psuCh1V: mechCodeVector.forces[0]?.magnitudeN ?? 0,
        dmmValue: Number((pv.codeOk ? pv.userResultantN : pv.engineResultantN).toFixed(3)),
        dmmUnit: 'N',
        wavelengthLabel: pv.matched ? 'PARITY OK' : 'MISMATCH',
      });
      return;
    }
    if (spec.benchType === 'mech_code_beam') {
      const sol = solveBeamReactions(
        mechCodeBeam.lengthM,
        [{ id: 'A', kind: 'hinge', xM: mechCodeBeam.supportAXM }, { id: 'B', kind: 'roller', xM: mechCodeBeam.supportBXM }],
        [
          { id: 'W1', kind: 'point', magnitudeN: mechCodeBeam.w1N, xM: mechCodeBeam.x1M, angleDeg: -90 },
          { id: 'W2', kind: 'point', magnitudeN: mechCodeBeam.w2N, xM: mechCodeBeam.x2M, angleDeg: -90 },
          ...(mechCodeBeam.udlNpm > 0 ? [{ kind: 'distributed' as const, startXM: 0, endXM: mechCodeBeam.lengthM, startIntensityNpm: mechCodeBeam.udlNpm, endIntensityNpm: mechCodeBeam.udlNpm }] : []),
        ],
      );
      recordTrial({
        psuCh1V: mechCodeBeam.x1M,
        dmmValue: Number((sol.supports[1]?.ryN ?? 0).toFixed(2)),
        dmmUnit: 'N',
        wavelengthLabel: `RA=${(sol.supports[0]?.ryN ?? 0).toFixed(1)}N · UDL=${mechCodeBeam.udlNpm}`,
      });
      return;
    }
    const reading = solved.dmmReading;
    const val = reading?.value ?? 0;
    const unit = reading?.unit ?? 'V';
    const loadComp = spec.variableLoadId
      ? components.find((c) => c.id === spec.variableLoadId)
      : undefined;
    const loadOhms = loadComp && loadComp.kind === 'resistor' ? loadComp.resistanceOhms : null;

    let loadPowerMw: number | null = null;
    if (loadComp && solved.solution.branchPowers[loadComp.id] !== undefined) {
      loadPowerMw = Number((Math.abs(solved.solution.branchPowers[loadComp.id]) * 1000).toFixed(3));
    }

    const filterOpt = WAVELENGTH_FILTERS.find((f) => f.id === optics.filterId);
    const wavelengthLabel = !optics.lampOn
      ? 'Lamp Off'
      : !optics.lensInstalled
        ? 'No Filter'
        : filterOpt?.label ?? optics.filterId;

    const row: ObservationRow = {
      id: rowSeqRef.current++,
      timestamp: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      experimentId,
      psuCh1V:
        spec.benchType === 'three_phase'
          ? threePhase.lineVoltageRmsV
          : spec.benchType === 'transformer'
            ? transformer.variacVoltageV
            : spec.benchType === 'dc_machine'
              ? dcMachine.supplyVoltageV
              : psu.ch1.powerOn
                ? Number((psu.ch1.coarseV + psu.ch1.fineV).toFixed(2))
                : 0,
      psuCh2V: psu.ch2.powerOn ? Number((psu.ch2.coarseV + psu.ch2.fineV).toFixed(2)) : 0,
      dmmMode: dmm.mode,
      dmmValue:
        spec.benchType === 'ac_rlc'
          ? Number(((solvedAcRlc?.branchCurrents.AMM?.mag ?? 0) * 1000).toFixed(2))
          : spec.benchType === 'three_phase'
            ? Number((solvedThreePhase?.totalActivePowerW ?? 0).toFixed(2))
            : spec.benchType === 'transformer'
              ? Number((solvedTransformer?.pInputW ?? 0).toFixed(2))
              : spec.benchType === 'dc_machine'
                ? Number((solvedDcMachine?.speedRpm ?? 0).toFixed(1))
                : Number(val.toFixed(3)),
      dmmUnit:
        spec.benchType === 'ac_rlc'
          ? 'mA'
          : spec.benchType === 'three_phase' || spec.benchType === 'transformer'
            ? 'W'
            : spec.benchType === 'dc_machine'
              ? 'RPM'
              : unit,
      wavelengthLabel,
      loadOhms,
      loadPowerMw,
      frequencyHz: spec.benchType === 'ac_rlc' ? acRlc.frequencyHz : null,
      irradianceMwCm2: spec.benchType === 'optics' ? getEffectiveIrradianceMwCm2(optics) : null,
    };
    setObservations((prev) => [...prev, row]);
  };

  const clearObservations = () => setObservations([]);

  const value: LabContextValue = {
    experimentId,
    spec,
    specs,
    experimentOrder,
    presenterMode,
    mode,
    activeCamera,
    psu,
    psuHvUnlocked,
    setPsuHvUnlocked,
    dmm,
    optics,
    fgen,
    acRlc,
    threePhase,
    transformer,
    dcMachine,
    microscope,
    laser,
    planck,
    pt100,
    hall,
    ultrasonic,
    electronScope,
    mechForceRig,
    mechBellCrank,
    mechJibCrane,
    mechBeam,
    mechFriction,
    mechRestitution,
    mechRobot,
    mechCodeVector,
    mechCodeBeam,
    components,
    wires,
    selectedHole,
    selectedComponentId,
    placingPart,
    hoveredId,
    observations,
    resetCount,
    solved,
    solvedTransient,
    solvedAcRlc,
    solvedAcSweep,
    solvedThreePhase,
    solvedTransformer,
    solvedDcMachine,
    solvedCrossCheck,
    guidedProgress,
    topologyMatchesTarget,
    selectExperiment,
    setMode,
    setActiveCamera,
    resetBench,
    updatePsuChannel,
    resetPsuFuse,
    updateDmm,
    resetDmmFuse,
    updateOptics,
    updateFgen,
    updateAcRlc,
    updateThreePhase,
    setThreePhaseConnection,
    updateTransformer,
    setTransformerMode,
    updateDcMachine,
    updateMicroscope,
    updateLaser,
    updatePlanck,
    updatePt100,
    updateHall,
    updateUltrasonic,
    updateElectronScope,
    updateMechForceRig,
    updateMechBellCrank,
    updateMechJibCrane,
    updateMechBeam,
    updateMechFriction,
    updateMechRestitution,
    updateMechRobot,
    updateMechCodeVector,
    updateMechCodeBeam,
    installFilterLens,
    removeFilterLens,
    setSelectedHole,
    setSelectedComponentId,
    startPlacingPart,
    pickHoleForPlacing,
    setHoveredId,
    addWire,
    removeWire,
    setVariableLoadOhms,
    addComponent,
    updateComponentValue,
    toggleSwitchComponent,
    removeComponent,
    toggleComponentPresent,
    recordObservation,
    recordTrial,
    clearObservations,
    togglePresenterMode,
    importCommunityExperiment,
    exportCurrentExperimentJson,
    buildShareUrl,
    shareHashError,
    clearShareHashError: () => setShareHashError(null),
  };

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

export function useLab(): LabContextValue {
  const ctx = useContext(LabContext);
  if (!ctx) throw new Error('useLab must be used inside LabProvider');
  return ctx;
}
