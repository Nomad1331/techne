import type { CircuitComponent, DmmMode, JumperWire, TerminalRef } from '@techne/engine';

export type PracticalBenchId =
  | 'AP-07'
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
  benchType: 'optics' | 'breadboard' | 'ac_rlc' | 'three_phase' | 'transformer' | 'dc_machine';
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
