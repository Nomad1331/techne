import type { CircuitComponent, DmmMode, JumperWire, TerminalRef } from '@techne/engine';

export type PracticalBenchId =
  | 'AP-07'
  | 'BEEE-01'
  | 'BEEE-02'
  | 'BEEE-03'
  | 'BEEE-04'
  | 'BEEE-09'
  | 'BEEE-10'
  | 'FREESTYLE';

export interface PracticalBenchPreset {
  id: PracticalBenchId;
  shortCode: string;
  title: string;
  subject: 'AP' | 'BEEE' | 'SANDBOX';
  benchType: 'optics' | 'breadboard';
  defaultCamera: 'overview' | 'breadboard' | 'psu' | 'optics' | 'dmm';
  formulaNote: string;
  initialCh1V: number;
  initialCh1PowerOn?: boolean;
  initialCh2V: number;
  ch2PowerOn: boolean;
  initialDmmMode: DmmMode;
  hasFgenCro?: boolean;
  colorCodeTargetId?: string;
  initialFgen?: {
    enabled: boolean;
    amplitudeMv: number;
    frequencyHz: number;
  };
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
    xKey: 'psuCh1V' | 'loadOhms' | 'wavelengthNm' | 'irradiance';
    yKey: 'dmmValue' | 'loadPowerMw';
  };
  guidedSteps: Array<{
    id: string;
    title: string;
    detail: string;
    requiredWires?: Array<[TerminalRef, TerminalRef]>;
  }>;
}
