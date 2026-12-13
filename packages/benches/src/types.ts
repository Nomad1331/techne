import type { CircuitComponent, DmmMode, JumperWire, TerminalRef } from '@techne/engine';

export type PracticalBenchId =
  | 'AP-01'
  | 'AP-02'
  | 'AP-03'
  | 'AP-04'
  | 'AP-05'
  | 'AP-06'
  | 'AP-07'
  | 'AP-08'
  | 'AP-09'
  | 'AP-10'
  | 'AP-11'
  | 'BEEE-01'
  | 'BEEE-02'
  | 'BEEE-03'
  | 'BEEE-04'
  | 'BEEE-05'
  | 'BEEE-06'
  | 'BEEE-07'
  | 'BEEE-08'
  | 'BEEE-09'
  | 'BEEE-10'
  | 'BEEE-11*'
  | 'FREESTYLE';

export interface OpticsMicroscopePresetConfig {
  mode: 'wedge' | 'newton';
  wavelengthNm: number;
  medium: 'air' | 'water' | 'oil';
  wireThicknessUm: number;
  plateLengthMm: number;
  lensRadiusMm: number;
  carriageMm: number;
}

export interface OpticsLaserPresetConfig {
  mode: 'diffraction' | 'fibre';
  wavelengthNm: number;
  linesPerMm: number;
  screenDistanceCm: number;
  n1Core: number;
  n2Cladding: number;
  fibreScreenMm: number;
}

export interface OpticsPlanckPresetConfig {
  wavelengthNm: number;
  retardingVoltsV: number;
  intensityMwCm2: number;
  powerOn: boolean;
  displayMode: 'CURRENT' | 'VOLTAGE';
  currentMultiplier: 1 | 0.1 | 0.01 | 0.001;
  lampIntensityPct: number;
  voltageDirection: 'reverse' | 'forward';
  distanceCm: number;
  filterInstalled: boolean;
}

export interface Pt100PresetConfig {
  bathTempC: number;
  bridgeBalanceOhms: number;
  twoWireFault: boolean;
  stirrerOn: boolean;
  heaterPowerPct: number;
}

export interface HallEffectPresetConfig {
  sampleId: 'ge_p' | 'ge_n' | 'inas_n';
  coilCurrentA: number;
  sampleCurrentMa: number;
  probeOffsetMm: number;
}

export interface UltrasonicPresetConfig {
  reflectorCm: number;
  ambientTempC: number;
  carrierKhz: number;
  reflectorAngleDeg: number;
}

export interface ElectronScopePresetConfig {
  scope: 'SEM' | 'TEM';
  specimenId: 'au_nanoparticles' | 'al_cu_grain' | 'si_microchip';
  beamKv: number;
  workingDistanceMm: number;
  condenserPct: number;
  objectiveFocusPct: number;
  stigmatorX: number;
  stigmatorY: number;
  apertureUm: number;
  magnification: number;
  stageXUm: number;
  stageYUm: number;
  detectorMode: 'SE' | 'BSE';
  temMode: 'BRIGHT_FIELD' | 'SAED';
  cameraLengthMm: number;
}

export interface TransformerPresetConfig {
  mode: 'OC' | 'SC' | 'LOAD';
  variacVoltageV: number;
  frequencyHz: number;
  loadResistanceOhms: number;
  loadInductanceH: number;
}

export interface DcMachinePresetConfig {
  mode: 'MOTOR' | 'GENERATOR';
  supplyVoltageV: number;
  armatureRheostatOhms: number;
  fieldRheostatOhms: number;
  loadTorqueNm: number;
  primeMoverRpm: number;
  generatorLoadOhms: number;
  fieldOpenFault: boolean;
  explodedCutout: boolean;
}

export interface AcRlcPresetConfig {
  rmsV: number;
  frequencyHz: number;
  rOhms: number;
  lHenries: number;
  cFarads: number;
}

export interface ThreePhasePresetConfig {
  connection: 'STAR' | 'DELTA';
  lineVoltageRmsV: number;
  frequencyHz: number;
  neutralConnected: boolean;
  rOhms: number;
  lHenries: number;
  unbalanceFactorR: number;
  openLines: { R: boolean; Y: boolean; B: boolean; N: boolean };
}

export interface PracticalBenchPreset {
  id: PracticalBenchId;
  shortCode: string;
  title: string;
  subject: 'AP' | 'BEEE' | 'SANDBOX';
  benchType:
    | 'optics'
    | 'optics_microscope'
    | 'optics_laser'
    | 'optics_planck'
    | 'sensor_pt100'
    | 'sensor_hall'
    | 'sensor_ultrasonic'
    | 'em_sem'
    | 'em_tem'
    | 'breadboard'
    | 'ac_rlc'
    | 'three_phase'
    | 'transformer'
    | 'dc_machine';
  defaultCamera: 'overview' | 'breadboard' | 'psu' | 'optics' | 'dmm' | 'ac_bench';
  formulaNote: string;
  initialCh1V: number;
  initialCh1PowerOn?: boolean;
  initialCh2V: number;
  ch2PowerOn: boolean;
  initialDmmMode: DmmMode;
  hasFgenCro?: boolean;
  hasCrossCheck?: boolean;
  colorCodeTargetId?: string;
  initialFgen?: {
    enabled: boolean;
    amplitudeMv: number;
    frequencyHz: number;
  };
  initialAcRlc?: AcRlcPresetConfig;
  initialThreePhase?: ThreePhasePresetConfig;
  initialTransformer?: TransformerPresetConfig;
  initialDcMachine?: DcMachinePresetConfig;
  initialMicroscope?: OpticsMicroscopePresetConfig;
  initialLaser?: OpticsLaserPresetConfig;
  initialPlanck?: OpticsPlanckPresetConfig;
  initialPt100?: Pt100PresetConfig;
  initialHall?: HallEffectPresetConfig;
  initialUltrasonic?: UltrasonicPresetConfig;
  initialElectronScope?: ElectronScopePresetConfig;
  components: CircuitComponent[];
  assistedWires: JumperWire[];
  variableLoadId?: string;
  schematicHints: Array<{
    id: string;
    x: number;
    y: number;
    orientation?: 'H' | 'V';
    label?: string;
  }>;
  plotSpec: {
    title: string;
    xLabel: string;
    yLabel: string;
    xKey: 'psuCh1V' | 'loadOhms' | 'wavelengthNm' | 'irradiance' | 'frequencyHz';
    yKey: 'dmmValue' | 'loadPowerMw';
  };
  guidedSteps: Array<{
    id: string;
    title: string;
    detail: string;
    requiredWires?: Array<[TerminalRef, TerminalRef]>;
  }>;
}
