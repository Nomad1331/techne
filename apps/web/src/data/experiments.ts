import {
  AMRD_01_FORCE_TABLE,
  AMRD_02_POLYGON_BOARD,
  AMRD_03_NONCONCURRENT_BAR,
  AMRD_04_LAMI_TABLE,
  AMRD_05_BELL_CRANK,
  AMRD_06_JIB_CRANE,
  AMRD_07_BEAM_REACTIONS,
  AMRD_08_FRICTION_PLANE,
  AMRD_09_RESTITUTION,
  AMRD_10_ROBOT_DH,
  AMRD_11_CODE_VECTOR,
  AMRD_12_CODE_BEAM,
  AP_01_WEDGE_FILM,
  AP_02_PT100,
  AP_03_LASER_DIFFRACTION,
  AP_04_OPTICAL_FIBRE,
  AP_05_HALL,
  AP_06_ULTRASONIC,
  AP_07_PHOTODIODE,
  AP_08_SEM,
  AP_09_PLANCK_PHOTOCELL,
  AP_10_NEWTONS_RINGS,
  AP_11_TEM,
  BEEE_01_SAFETY_INSTRUMENTS,
  BEEE_02_SUPERPOSITION,
  BEEE_03_THEVENIN,
  BEEE_04_NORTON_MPT,
  BEEE_05_RLC_RESONANCE,
  BEEE_06_THREE_PHASE,
  BEEE_07_TRANSFORMER,
  BEEE_08_DC_MACHINE,
  BEEE_09_ZENER,
  BEEE_10_CE_AMPLIFIER,
  BEEE_11_CROSSCHECK,
  type AcRlcPresetConfig,
  type BenchType,
  type DcMachinePresetConfig,
  type ElectronScopePresetConfig,
  type HallEffectPresetConfig,
  type MechBeamPresetConfig,
  type MechBellCrankPresetConfig,
  type MechCodeBeamPresetConfig,
  type MechCodeVectorPresetConfig,
  type MechForceRigPresetConfig,
  type MechFrictionPresetConfig,
  type MechJibCranePresetConfig,
  type MechRestitutionPresetConfig,
  type MechRobotPresetConfig,
  type OpticsLaserPresetConfig,
  type OpticsMicroscopePresetConfig,
  type OpticsPlanckPresetConfig,
  type PracticalBenchId,
  type PracticalBenchPreset,
  type Pt100PresetConfig,
  type ThreePhasePresetConfig,
  type TransformerPresetConfig,
  type UltrasonicPresetConfig,
} from '@techne/benches';
import type {
  CircuitComponent,
  DmmMode,
  JumperWire,
  TerminalRef,
} from '@techne/engine';
import catalogJson from '../../../../data/practicals_catalog.json';
import type { CameraPresetId } from '../scene/SceneController.js';

export type ExperimentId = PracticalBenchId | (string & {});
export type LabMode = 'guided' | 'assisted' | 'freestyle';
export type WavelengthFilterId = '405' | '470' | '525' | '590' | '635' | '850' | 'dark';

export interface WavelengthFilterOption {
  id: WavelengthFilterId;
  wavelengthNm: number | 'dark';
  label: string;
  colorHex: string;
}

export const WAVELENGTH_FILTERS: WavelengthFilterOption[] = [
  { id: '405', wavelengthNm: 405, label: '405 nm Violet', colorHex: '#8b5cf6' },
  { id: '470', wavelengthNm: 470, label: '470 nm Blue', colorHex: '#3b82f6' },
  { id: '525', wavelengthNm: 525, label: '525 nm Green', colorHex: '#22c55e' },
  { id: '590', wavelengthNm: 590, label: '590 nm Yellow', colorHex: '#eab308' },
  { id: '635', wavelengthNm: 635, label: '635 nm Red', colorHex: '#ef4444' },
  { id: '850', wavelengthNm: 850, label: '850 nm IR', colorHex: '#991b1b' },
  { id: 'dark', wavelengthNm: 'dark', label: 'Dark Cap (Opaque)', colorHex: '#1e293b' },
];

export interface PsuChannelConfig {
  powerOn: boolean;
  coarseV: number;
  fineV: number;
  currentLimitA: number;
  displayMode: 'VOLTS' | 'AMPS';
  refMode: 'INT' | 'EXT';
  fuseBlown: boolean;
}

export interface PsuConfig {
  ch1: PsuChannelConfig;
  ch2: PsuChannelConfig;
}

export interface DmmConfig {
  mode: DmmMode;
  socket: 'VOmA' | '10A';
  fuseBlown: boolean;
}

export interface OpticalConfig {
  lampOn: boolean;
  filterId: WavelengthFilterId;
  lensInstalled: boolean;
  irradianceMwCm2: number;
  distanceCm: number;
}

export interface FgenConfig {
  enabled: boolean;
  amplitudeMv: number;
  frequencyHz: number;
}

export type AcRlcConfig = AcRlcPresetConfig;
export interface ThreePhaseConfig extends ThreePhasePresetConfig {
  /** Active parallel cam load switches [R, Y, B] out of 6 per phase (default [3, 3, 3] = 50 Ohm balanced). */
  loadSteps: [number, number, number];
  /** Portable benchtop analog meter probe selector: Line (VL / IL) or Phase (Vph / Iph). */
  meterProbeMode: 'LINE' | 'PHASE';
}
export type TransformerConfig = TransformerPresetConfig;
export type DcMachineConfig = DcMachinePresetConfig;
export type OpticsMicroscopeConfig = OpticsMicroscopePresetConfig;
export type OpticsLaserConfig = OpticsLaserPresetConfig;
export type OpticsPlanckConfig = OpticsPlanckPresetConfig;
export type Pt100Config = Pt100PresetConfig;
export type HallEffectConfig = HallEffectPresetConfig;
export type UltrasonicConfig = UltrasonicPresetConfig;
export type ElectronScopeConfig = ElectronScopePresetConfig;
export type MechForceRigConfig = MechForceRigPresetConfig;
export type MechBellCrankConfig = MechBellCrankPresetConfig;
export type MechJibCraneConfig = MechJibCranePresetConfig;
export type MechBeamConfig = MechBeamPresetConfig;
export type MechFrictionConfig = MechFrictionPresetConfig;
export type MechRestitutionConfig = MechRestitutionPresetConfig;
export type MechRobotConfig = MechRobotPresetConfig;
export type MechCodeVectorConfig = MechCodeVectorPresetConfig;
export type MechCodeBeamConfig = MechCodeBeamPresetConfig;

export function makeTransformerWires(mode: TransformerConfig['mode']): JumperWire[] {
  const wires: JumperWire[] = [
    { id: 'w-xf-1', from: 'XF:VAR_P1', to: 'XF:PRI_H1', color: '#ef4444' },
    { id: 'w-xf-2', from: 'XF:VAR_P2', to: 'XF:PRI_H2', color: '#1e293b' },
  ];
  if (mode === 'SC') {
    wires.push({ id: 'w-xf-sc', from: 'XF:SEC_X1', to: 'XF:SEC_X2', color: '#f59e0b' });
  } else if (mode === 'LOAD') {
    wires.push(
      { id: 'w-xf-l1', from: 'XF:SEC_X1', to: 'XF:LOAD_A', color: '#38bdf8' },
      { id: 'w-xf-l2', from: 'XF:SEC_X2', to: 'XF:LOAD_B', color: '#1e293b' },
    );
  }
  return wires;
}

export function makeThreePhaseWires(connection: 'STAR' | 'DELTA', neutralConnected: boolean): JumperWire[] {
  const feeds: JumperWire[] = [
    { id: 'w-3p-r', from: '3P:R_SUP', to: '3P:Z1_A', color: '#ef4444' },
    { id: 'w-3p-y', from: '3P:Y_SUP', to: '3P:Z2_A', color: '#eab308' },
    { id: 'w-3p-b', from: '3P:B_SUP', to: '3P:Z3_A', color: '#3b82f6' },
  ];
  if (connection === 'STAR') {
    feeds.push(
      { id: 'w-3p-n1', from: '3P:Z1_B', to: '3P:Z2_B', color: '#94a3b8' },
      { id: 'w-3p-n2', from: '3P:Z2_B', to: '3P:Z3_B', color: '#94a3b8' },
    );
    if (neutralConnected) {
      feeds.push({ id: 'w-3p-n3', from: '3P:Z3_B', to: '3P:N_SUP', color: '#64748b' });
    }
    return feeds;
  }
  feeds.push(
    { id: 'w-3p-d1', from: '3P:Z1_B', to: '3P:Y_SUP', color: '#fb923c' },
    { id: 'w-3p-d2', from: '3P:Z2_B', to: '3P:B_SUP', color: '#60a5fa' },
    { id: 'w-3p-d3', from: '3P:Z3_B', to: '3P:R_SUP', color: '#f87171' },
  );
  return feeds;
}

export interface SchematicPositionHint {
  id: string;
  x: number;
  y: number;
  orientation?: 'H' | 'V';
  label?: string;
}

export interface PlotAxisSpec {
  title: string;
  xLabel: string;
  yLabel: string;
  xKey: 'psuCh1V' | 'loadOhms' | 'wavelengthNm' | 'irradiance' | 'frequencyHz';
  yKey: 'dmmValue' | 'loadPowerMw';
}

export interface GuidedStepDef {
  id: string;
  title: string;
  detail: string;
  requiredWires?: Array<[TerminalRef, TerminalRef]>;
}

export interface ExperimentSpec {
  id: ExperimentId;
  shortCode: string;
  title: string;
  manualTitle?: string;
  subject: 'AP' | 'BEEE' | 'AMRD' | 'SANDBOX';
  benchType: BenchType;
  defaultCamera: CameraPresetId;
  videoUrl: string;
  videoTitle: string;
  formulaNote: string;
  hasFgenCro?: boolean;
  hasCrossCheck?: boolean;
  colorCodeTargetId?: string;
  initialFgen: FgenConfig;
  initialAcRlc: AcRlcConfig;
  initialThreePhase: ThreePhaseConfig;
  initialTransformer: TransformerConfig;
  initialDcMachine: DcMachineConfig;
  initialMicroscope: OpticsMicroscopeConfig;
  initialLaser: OpticsLaserConfig;
  initialPlanck: OpticsPlanckConfig;
  initialPt100: Pt100Config;
  initialHall: HallEffectConfig;
  initialUltrasonic: UltrasonicConfig;
  initialElectronScope: ElectronScopeConfig;
  initialMechForceRig: MechForceRigConfig;
  initialMechBellCrank: MechBellCrankConfig;
  initialMechJibCrane: MechJibCraneConfig;
  initialMechBeam: MechBeamConfig;
  initialMechFriction: MechFrictionConfig;
  initialMechRestitution: MechRestitutionConfig;
  initialMechRobot: MechRobotConfig;
  initialMechCodeVector: MechCodeVectorConfig;
  initialMechCodeBeam: MechCodeBeamConfig;
  initialPsu: PsuConfig;
  initialDmm: DmmConfig;
  initialOptics: OpticalConfig;
  components: CircuitComponent[];
  assistedWires: JumperWire[];
  variableLoadId?: string;
  schematicHints: SchematicPositionHint[];
  plotSpec: PlotAxisSpec;
  guidedSteps: GuidedStepDef[];
}

interface CatalogEntry {
  id: string;
  manualTitle: string;
  videoUrl: string;
  videoTitle: string;
}

const catalogMap = new Map<string, CatalogEntry>(
  (catalogJson.practicals as CatalogEntry[]).map((entry) => [entry.id, entry]),
);

function catalogInfo(id: string): { videoUrl: string; videoTitle: string; manualTitle: string } {
  const entry = catalogMap.get(id);
  return {
    videoUrl: entry?.videoUrl ?? 'https://www.youtube.com/',
    videoTitle: entry?.videoTitle ?? 'Reference Lab Video',
    manualTitle: entry?.manualTitle ?? id,
  };
}

const DEFAULT_OPTICS: OpticalConfig = {
  lampOn: true,
  filterId: '470',
  lensInstalled: true,
  irradianceMwCm2: 18,
  distanceCm: 15,
};

const DEFAULT_AC_RLC: AcRlcConfig = {
  rmsV: 10,
  frequencyHz: 1000,
  rOhms: 20,
  lHenries: 0.015,
  cFarads: 1e-6,
};

const DEFAULT_THREE_PHASE: ThreePhaseConfig = {
  connection: 'STAR',
  lineVoltageRmsV: 415,
  frequencyHz: 50,
  neutralConnected: true,
  rOhms: 50,
  lHenries: 0.08,
  unbalanceFactorR: 1.0,
  openLines: { R: false, Y: false, B: false, N: false },
  loadSteps: [3, 3, 3],
  meterProbeMode: 'LINE',
};

const DEFAULT_TRANSFORMER: TransformerConfig = {
  mode: 'OC',
  variacVoltageV: 230,
  frequencyHz: 50,
  loadResistanceOhms: 50,
  loadInductanceH: 0,
};

const DEFAULT_DC_MACHINE: DcMachineConfig = {
  mode: 'MOTOR',
  supplyVoltageV: 220,
  armatureRheostatOhms: 0,
  fieldRheostatOhms: 0,
  loadTorqueNm: 1.2,
  primeMoverRpm: 1500,
  generatorLoadOhms: 40,
  fieldOpenFault: false,
  explodedCutout: false,
};

const DEFAULT_MICROSCOPE: OpticsMicroscopeConfig = {
  mode: 'newton',
  wavelengthNm: 589.3,
  medium: 'air',
  carriageMm: 20.0,
  lensRadiusMm: 1000,
  wireThicknessUm: 29.5,
  plateLengthMm: 50,
};

const DEFAULT_LASER: OpticsLaserConfig = {
  mode: 'diffraction',
  wavelengthNm: 632.8,
  linesPerMm: 300,
  screenDistanceCm: 35,
  n1Core: 1.492,
  n2Cladding: 1.417,
  fibreScreenMm: 25,
};

const DEFAULT_PLANCK: OpticsPlanckConfig = {
  wavelengthNm: 470,
  retardingVoltsV: 0.0,
  intensityMwCm2: 18,
  powerOn: true,
  displayMode: 'CURRENT',
  currentMultiplier: 0.1,
  lampIntensityPct: 75,
  voltageDirection: 'reverse',
  distanceCm: 30,
  filterInstalled: true,
};

const DEFAULT_PT100: Pt100Config = {
  bathTempC: 25,
  bridgeBalanceOhms: 109.73,
  twoWireFault: false,
  stirrerOn: true,
  heaterPowerPct: 0,
};

const DEFAULT_HALL: HallEffectConfig = {
  sampleId: 'ge_p',
  coilCurrentA: 3.0,
  sampleCurrentMa: 5.0,
  probeOffsetMm: 0,
};

const DEFAULT_ULTRASONIC: UltrasonicConfig = {
  reflectorCm: 45,
  ambientTempC: 20,
  carrierKhz: 40,
  reflectorAngleDeg: 0,
};

const DEFAULT_ELECTRON_SCOPE: ElectronScopeConfig = {
  scope: 'SEM',
  specimenId: 'au_nanoparticles',
  beamKv: 15,
  workingDistanceMm: 10,
  condenserPct: 45,
  objectiveFocusPct: 50,
  stigmatorX: 4,
  stigmatorY: -3,
  apertureUm: 50,
  magnification: 20000,
  stageXUm: 0,
  stageYUm: 0,
  detectorMode: 'SE',
  temMode: 'BRIGHT_FIELD',
  cameraLengthMm: 600,
};

const DEFAULT_MECH_FORCE_RIG: MechForceRigConfig = AMRD_01_FORCE_TABLE.initialMechForceRig!;
const DEFAULT_MECH_BELL_CRANK: MechBellCrankConfig = AMRD_05_BELL_CRANK.initialMechBellCrank!;
const DEFAULT_MECH_JIB_CRANE: MechJibCraneConfig = AMRD_06_JIB_CRANE.initialMechJibCrane!;
const DEFAULT_MECH_BEAM: MechBeamConfig = AMRD_07_BEAM_REACTIONS.initialMechBeam!;
const DEFAULT_MECH_FRICTION: MechFrictionConfig = AMRD_08_FRICTION_PLANE.initialMechFriction!;
const DEFAULT_MECH_RESTITUTION: MechRestitutionConfig = AMRD_09_RESTITUTION.initialMechRestitution!;
const DEFAULT_MECH_ROBOT: MechRobotConfig = AMRD_10_ROBOT_DH.initialMechRobot!;
const DEFAULT_MECH_CODE_VECTOR: MechCodeVectorConfig = AMRD_11_CODE_VECTOR.initialMechCodeVector!;
const DEFAULT_MECH_CODE_BEAM: MechCodeBeamConfig = AMRD_12_CODE_BEAM.initialMechCodeBeam!;

export function experimentFromPreset(
  preset: PracticalBenchPreset,
  metadata?: { manualTitle?: string; videoUrl?: string; videoTitle?: string },
): ExperimentSpec {
  const cat = catalogInfo(preset.id);
  const manualTitle = metadata?.manualTitle ?? cat.manualTitle;
  const videoUrl = metadata?.videoUrl ?? cat.videoUrl;
  const videoTitle = metadata?.videoTitle ?? cat.videoTitle;
  return {
    ...preset,
    manualTitle,
    videoUrl,
    videoTitle,
    initialFgen: preset.initialFgen ?? { enabled: false, amplitudeMv: 20, frequencyHz: 1000 },
    initialAcRlc: { ...DEFAULT_AC_RLC, ...preset.initialAcRlc },
    initialThreePhase: {
      ...DEFAULT_THREE_PHASE,
      ...preset.initialThreePhase,
      openLines: { ...DEFAULT_THREE_PHASE.openLines, ...preset.initialThreePhase?.openLines },
      loadSteps:
        (preset.initialThreePhase as Partial<ThreePhaseConfig> | undefined)?.loadSteps ?? [3, 3, 3],
      meterProbeMode:
        (preset.initialThreePhase as Partial<ThreePhaseConfig> | undefined)?.meterProbeMode ?? 'LINE',
    },
    initialTransformer: { ...DEFAULT_TRANSFORMER, ...preset.initialTransformer },
    initialDcMachine: { ...DEFAULT_DC_MACHINE, ...preset.initialDcMachine },
    initialMicroscope: { ...DEFAULT_MICROSCOPE, ...preset.initialMicroscope },
    initialLaser: { ...DEFAULT_LASER, ...preset.initialLaser },
    initialPlanck: { ...DEFAULT_PLANCK, ...preset.initialPlanck },
    initialPt100: { ...DEFAULT_PT100, ...preset.initialPt100 },
    initialHall: { ...DEFAULT_HALL, ...preset.initialHall },
    initialUltrasonic: { ...DEFAULT_ULTRASONIC, ...preset.initialUltrasonic },
    initialElectronScope: { ...DEFAULT_ELECTRON_SCOPE, ...preset.initialElectronScope },
    initialMechForceRig: { ...DEFAULT_MECH_FORCE_RIG, ...preset.initialMechForceRig },
    initialMechBellCrank: { ...DEFAULT_MECH_BELL_CRANK, ...preset.initialMechBellCrank },
    initialMechJibCrane: { ...DEFAULT_MECH_JIB_CRANE, ...preset.initialMechJibCrane },
    initialMechBeam: { ...DEFAULT_MECH_BEAM, ...preset.initialMechBeam },
    initialMechFriction: { ...DEFAULT_MECH_FRICTION, ...preset.initialMechFriction },
    initialMechRestitution: { ...DEFAULT_MECH_RESTITUTION, ...preset.initialMechRestitution },
    initialMechRobot: {
      ...DEFAULT_MECH_ROBOT,
      ...preset.initialMechRobot,
      ikTarget: { ...DEFAULT_MECH_ROBOT.ikTarget, ...preset.initialMechRobot?.ikTarget },
    },
    initialMechCodeVector: { ...DEFAULT_MECH_CODE_VECTOR, ...preset.initialMechCodeVector },
    initialMechCodeBeam: { ...DEFAULT_MECH_CODE_BEAM, ...preset.initialMechCodeBeam },
    initialPsu: {
      ch1: {
        powerOn: preset.initialCh1PowerOn ?? true,
        coarseV: Math.floor(preset.initialCh1V),
        fineV: Number((preset.initialCh1V % 1).toFixed(2)),
        currentLimitA: preset.benchType === 'optics' ? 0.5 : 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
      ch2: {
        powerOn: preset.ch2PowerOn || (preset.initialCh1PowerOn ?? true),
        coarseV: Math.floor(preset.initialCh2V),
        fineV: Number((preset.initialCh2V % 1).toFixed(2)),
        currentLimitA: preset.benchType === 'optics' ? 0.5 : 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
    },
    initialDmm: { mode: preset.initialDmmMode, socket: 'VOmA', fuseBlown: false },
    initialOptics: preset.initialOptics
      ? { ...DEFAULT_OPTICS, ...preset.initialOptics }
      : { ...DEFAULT_OPTICS, lampOn: preset.benchType === 'optics' },
  };
}

export const EXPERIMENTS: Record<PracticalBenchId, ExperimentSpec> = {
  'AP-01': experimentFromPreset(AP_01_WEDGE_FILM),
  'AP-02': experimentFromPreset(AP_02_PT100),
  'AP-03': experimentFromPreset(AP_03_LASER_DIFFRACTION),
  'AP-04': experimentFromPreset(AP_04_OPTICAL_FIBRE),
  'AP-05': experimentFromPreset(AP_05_HALL),
  'AP-06': experimentFromPreset(AP_06_ULTRASONIC),
  'AP-07': experimentFromPreset(AP_07_PHOTODIODE),
  'AP-08': experimentFromPreset(AP_08_SEM),
  'AP-09': experimentFromPreset(AP_09_PLANCK_PHOTOCELL),
  'AP-10': experimentFromPreset(AP_10_NEWTONS_RINGS),
  'AP-11': experimentFromPreset(AP_11_TEM),
  'BEEE-01': experimentFromPreset(BEEE_01_SAFETY_INSTRUMENTS),
  'BEEE-02': experimentFromPreset(BEEE_02_SUPERPOSITION),
  'BEEE-03': experimentFromPreset(BEEE_03_THEVENIN),
  'BEEE-04': experimentFromPreset(BEEE_04_NORTON_MPT),
  'BEEE-05': experimentFromPreset(BEEE_05_RLC_RESONANCE),
  'BEEE-06': experimentFromPreset(BEEE_06_THREE_PHASE),
  'BEEE-07': experimentFromPreset(BEEE_07_TRANSFORMER),
  'BEEE-08': experimentFromPreset(BEEE_08_DC_MACHINE),
  'BEEE-09': experimentFromPreset(BEEE_09_ZENER),
  'BEEE-10': experimentFromPreset(BEEE_10_CE_AMPLIFIER),
  'BEEE-11*': experimentFromPreset(BEEE_11_CROSSCHECK),
  'AMRD-01': experimentFromPreset(AMRD_01_FORCE_TABLE),
  'AMRD-02': experimentFromPreset(AMRD_02_POLYGON_BOARD),
  'AMRD-03': experimentFromPreset(AMRD_03_NONCONCURRENT_BAR),
  'AMRD-04': experimentFromPreset(AMRD_04_LAMI_TABLE),
  'AMRD-05': experimentFromPreset(AMRD_05_BELL_CRANK),
  'AMRD-06': experimentFromPreset(AMRD_06_JIB_CRANE),
  'AMRD-07': experimentFromPreset(AMRD_07_BEAM_REACTIONS),
  'AMRD-08': experimentFromPreset(AMRD_08_FRICTION_PLANE),
  'AMRD-09': experimentFromPreset(AMRD_09_RESTITUTION),
  'AMRD-10': experimentFromPreset(AMRD_10_ROBOT_DH),
  'AMRD-11': experimentFromPreset(AMRD_11_CODE_VECTOR),
  'AMRD-12': experimentFromPreset(AMRD_12_CODE_BEAM),
  FREESTYLE: {
    id: 'FREESTYLE',
    shortCode: 'FREE',
    title: 'Freestyle · Open 830-Hole Prototyping Bench',
    subject: 'SANDBOX',
    benchType: 'breadboard',
    defaultCamera: 'overview',
    videoUrl: 'https://www.youtube.com/watch?v=YAlnEchWRQg',
    videoTitle: 'Techne Open Prototyping Workbench',
    formulaNote: 'Place components, patch wires, and probe any node live with MNA.',
    initialFgen: { enabled: false, amplitudeMv: 20, frequencyHz: 1000 },
    initialAcRlc: DEFAULT_AC_RLC,
    initialThreePhase: DEFAULT_THREE_PHASE,
    initialTransformer: DEFAULT_TRANSFORMER,
    initialDcMachine: DEFAULT_DC_MACHINE,
    initialMicroscope: DEFAULT_MICROSCOPE,
    initialLaser: DEFAULT_LASER,
    initialPlanck: DEFAULT_PLANCK,
    initialPt100: DEFAULT_PT100,
    initialHall: DEFAULT_HALL,
    initialUltrasonic: DEFAULT_ULTRASONIC,
    initialElectronScope: DEFAULT_ELECTRON_SCOPE,
    initialMechForceRig: DEFAULT_MECH_FORCE_RIG,
    initialMechBellCrank: DEFAULT_MECH_BELL_CRANK,
    initialMechJibCrane: DEFAULT_MECH_JIB_CRANE,
    initialMechBeam: DEFAULT_MECH_BEAM,
    initialMechFriction: DEFAULT_MECH_FRICTION,
    initialMechRestitution: DEFAULT_MECH_RESTITUTION,
    initialMechRobot: DEFAULT_MECH_ROBOT,
    initialMechCodeVector: DEFAULT_MECH_CODE_VECTOR,
    initialMechCodeBeam: DEFAULT_MECH_CODE_BEAM,
    initialPsu: {
      ch1: {
        powerOn: true,
        coarseV: 5,
        fineV: 0,
        currentLimitA: 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
      ch2: {
        powerOn: true,
        coarseV: 0,
        fineV: 0,
        currentLimitA: 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
    },
    initialDmm: { mode: 'DC_VOLTS', socket: 'VOmA', fuseBlown: false },
    initialOptics: { ...DEFAULT_OPTICS, lampOn: false },
    components: [
      { id: 'R1', kind: 'resistor', pins: ['B10', 'B15'], resistanceOhms: 1000 },
      { id: 'R2', kind: 'resistor', pins: ['C15', 'C20'], resistanceOhms: 1000 },
    ],
    assistedWires: [
      { id: 'w-free-1', from: 'PHY8240D:CH1+', to: 'A10', color: '#ef4444' },
      { id: 'w-free-2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
      { id: 'w-free-j1', from: 'E20', to: 'BOT-:16', color: '#1e293b' },
      { id: 'w-free-3', from: 'A15', to: 'DMM:VOmA', color: '#ef4444' },
      { id: 'w-free-4', from: 'DMM:COM', to: 'BOT-:16', color: '#1e293b' },
    ],
    schematicHints: [],
    plotSpec: {
      title: 'Live Bench Sweep',
      xLabel: 'V_CH1 (V)',
      yLabel: 'DMM Reading',
      xKey: 'psuCh1V',
      yKey: 'dmmValue',
    },
    guidedSteps: [],
  },
};

export const EXPERIMENT_ORDER: ExperimentId[] = [
  'AP-01',
  'AP-02',
  'AP-03',
  'AP-04',
  'AP-05',
  'AP-06',
  'AP-07',
  'AP-08',
  'AP-09',
  'AP-10',
  'AP-11',
  'BEEE-01',
  'BEEE-02',
  'BEEE-03',
  'BEEE-04',
  'BEEE-05',
  'BEEE-06',
  'BEEE-07',
  'BEEE-08',
  'BEEE-09',
  'BEEE-10',
  'BEEE-11*',
  'AMRD-01',
  'AMRD-02',
  'AMRD-03',
  'AMRD-04',
  'AMRD-05',
  'AMRD-06',
  'AMRD-07',
  'AMRD-08',
  'AMRD-09',
  'AMRD-10',
  'AMRD-11',
  'AMRD-12',
  'FREESTYLE',
];
