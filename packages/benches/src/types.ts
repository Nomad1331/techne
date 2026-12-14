import type { CircuitComponent, DHRowInput, DmmMode, JumperWire, RobotPresetId, TerminalRef } from '@techne/engine';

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
  | 'AMRD-01'
  | 'AMRD-02'
  | 'AMRD-03'
  | 'AMRD-04'
  | 'AMRD-05'
  | 'AMRD-06'
  | 'AMRD-07'
  | 'AMRD-08'
  | 'AMRD-09'
  | 'AMRD-10'
  | 'AMRD-11'
  | 'AMRD-12'
  | 'FREESTYLE';

export interface OpticsPresetConfig {
  lampOn: boolean;
  filterId: '405' | '470' | '525' | '590' | '635' | '850' | 'dark';
  lensInstalled: boolean;
  irradianceMwCm2: number;
  distanceCm: number;
}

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

export type BenchType =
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
  | 'dc_machine'
  | 'mech_force_table'
  | 'mech_force_board'
  | 'mech_nonconcurrent'
  | 'mech_bell_crank'
  | 'mech_jib_crane'
  | 'mech_beam'
  | 'mech_friction'
  | 'mech_restitution'
  | 'mech_robot_dh'
  | 'mech_code_vector'
  | 'mech_code_beam';

export interface MechForceEntry {
  id: string;
  label: string;
  magnitudeN: number;
  angleDeg: number;
  xM: number;
  yM: number;
}

export interface MechForceRigPresetConfig {
  variant: 'concurrent' | 'polygon' | 'nonconcurrent' | 'lami';
  barLengthM: number;
  forces: MechForceEntry[];
}

export interface MechBellCrankPresetConfig {
  leverAngleDeg: number;
  springArmLengthM: number;
  springTensionN: number;
  loads: Array<{ id: string; weightN: number; distanceM: number }>;
}

export interface MechJibCranePresetConfig {
  loadN: number;
  postHeightM: number;
  jibLengthM: number;
  tieLengthM: number;
}

export interface MechBeamPresetConfig {
  lengthM: number;
  supportStyle: 'simply_supported' | 'cantilever';
  supportAXM: number;
  supportBXM: number;
  pointLoads: Array<{ id: string; magnitudeN: number; xM: number; angleDeg: number }>;
  udlEnabled: boolean;
  udlStartM: number;
  udlEndM: number;
  udlStartNpm: number;
  udlEndNpm: number;
  appliedMomentNm: number;
  appliedMomentXM: number;
}

export interface MechFrictionPresetConfig {
  surfaceId: 'wood_wood' | 'steel_wood' | 'brass_steel' | 'glass_glass' | 'custom';
  muStatic: number;
  muKinetic: number;
  inclineDeg: number;
  blockMassKg: number;
  panMassKg: number;
}

export interface MechRestitutionPresetConfig {
  mode: 'drop' | 'collision';
  materialId: 'steel_steel' | 'glass_marble' | 'rubber_steel' | 'brass_wood' | 'putty' | 'custom';
  restitutionE: number;
  dropHeightM: number;
  m1Kg: number;
  u1Mps: number;
  m2Kg: number;
  u2Mps: number;
  dropSeq: number;
}

export interface MechRobotPresetConfig {
  presetId: RobotPresetId;
  rows: DHRowInput[];
  showFrames: boolean;
  showTrace: boolean;
  ikTarget: {
    x: number;
    y: number;
    z: number;
    rollDeg: number;
    pitchDeg: number;
    yawDeg: number;
    useOrientation: boolean;
  };
  animSeq: number;
}

export interface MechCodeVectorPresetConfig {
  forces: MechForceEntry[];
  fxExpr: string;
  fyExpr: string;
  resultantExpr: string;
  angleExpr: string;
}

export interface MechCodeBeamPresetConfig {
  lengthM: number;
  supportAXM: number;
  supportBXM: number;
  w1N: number;
  x1M: number;
  w2N: number;
  x2M: number;
  udlNpm: number;
  rbExpr: string;
  raExpr: string;
}

export interface PracticalBenchPreset {
  id: PracticalBenchId;
  shortCode: string;
  title: string;
  subject: 'AP' | 'BEEE' | 'AMRD' | 'SANDBOX';
  benchType: BenchType;
  defaultCamera: 'overview' | 'breadboard' | 'psu' | 'optics' | 'dmm' | 'ac_bench' | 'mech_rig' | 'mech_top';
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
  initialOptics?: OpticsPresetConfig;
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
  initialMechForceRig?: MechForceRigPresetConfig;
  initialMechBellCrank?: MechBellCrankPresetConfig;
  initialMechJibCrane?: MechJibCranePresetConfig;
  initialMechBeam?: MechBeamPresetConfig;
  initialMechFriction?: MechFrictionPresetConfig;
  initialMechRestitution?: MechRestitutionPresetConfig;
  initialMechRobot?: MechRobotPresetConfig;
  initialMechCodeVector?: MechCodeVectorPresetConfig;
  initialMechCodeBeam?: MechCodeBeamPresetConfig;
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
