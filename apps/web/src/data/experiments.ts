import catalogJson from '../../../../data/practicals_catalog.json';
import type {
  CircuitComponent,
  DmmMode,
  JumperWire,
  TerminalRef,
} from '@techne/engine';
import type { CameraPresetId } from '../scene/SceneController.js';

export type ExperimentId =
  | 'AP-07'
  | 'BEEE-02'
  | 'BEEE-03'
  | 'BEEE-04'
  | 'BEEE-09'
  | 'FREESTYLE';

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
  xKey: 'psuCh1V' | 'loadOhms' | 'wavelengthNm' | 'irradiance';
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
  subject: 'AP' | 'BEEE' | 'SANDBOX';
  benchType: 'optics' | 'breadboard';
  defaultCamera: CameraPresetId;
  videoUrl: string;
  videoTitle: string;
  formulaNote: string;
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

export const EXPERIMENTS: Record<ExperimentId, ExperimentSpec> = {
  'AP-07': {
    id: 'AP-07',
    shortCode: 'AP-07',
    title: 'AP-07 · Photodiode I-V Characteristics',
    subject: 'AP',
    benchType: 'optics',
    defaultCamera: 'optics',
    ...catalogInfo('AP-07'),
    formulaNote: 'I_rev = I_dark + R(λ) · E_eff · A_pd  (μA)',
    initialPsu: {
      ch1: {
        powerOn: true,
        coarseV: 3,
        fineV: 0,
        currentLimitA: 0.5,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
      ch2: {
        powerOn: false,
        coarseV: 0,
        fineV: 0,
        currentLimitA: 0.5,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
    },
    initialDmm: { mode: 'DC_UA', socket: 'VOmA', fuseBlown: false },
    initialOptics: { ...DEFAULT_OPTICS },
    components: [
      {
        id: 'PD1',
        kind: 'photodiode',
        pins: ['OPTICS:PD_ANODE', 'OPTICS:PD_CATHODE'],
        wavelengthNm: 470,
        irradianceMwCm2: 18,
        activeAreaCm2: 0.04,
      },
    ],
    assistedWires: [
      { id: 'w-ap07-1', from: 'PHY8240D:CH1+', to: 'DMM:VOmA', color: '#ef4444' },
      { id: 'w-ap07-2', from: 'DMM:COM', to: 'OPTICS:PD_CATHODE', color: '#f59e0b' },
      { id: 'w-ap07-3', from: 'OPTICS:PD_ANODE', to: 'PHY8240D:CH1-', color: '#1e293b' },
    ],
    schematicHints: [
      { id: 'PSU_CH1', x: 76, y: 120, orientation: 'V', label: 'CH1' },
      { id: 'DMM1', x: 195, y: 46, orientation: 'H', label: 'μA' },
      { id: 'PD1', x: 300, y: 120, orientation: 'V', label: 'PD' },
    ],
    plotSpec: {
      title: 'Photodiode Reverse I-V',
      xLabel: 'Reverse Bias V_CH1 (V)',
      yLabel: 'Photocurrent (μA)',
      xKey: 'psuCh1V',
      yKey: 'dmmValue',
    },
    guidedSteps: [
      {
        id: 'ap07-bias',
        title: 'Wire CH1 + through DMM (μA) to PD Cathode',
        detail: 'Connect PHY8240D CH1+ -> DMM VΩmA and DMM COM -> Photodiode Cathode.',
        requiredWires: [
          ['PHY8240D:CH1+', 'DMM:VOmA'],
          ['DMM:COM', 'OPTICS:PD_CATHODE'],
        ],
      },
      {
        id: 'ap07-return',
        title: 'Return PD Anode to CH1 -',
        detail: 'Complete reverse-bias loop from Photodiode Anode to PHY8240D CH1-.',
        requiredWires: [['OPTICS:PD_ANODE', 'PHY8240D:CH1-']],
      },
    ],
  },

  'BEEE-02': {
    id: 'BEEE-02',
    shortCode: 'BEEE-02',
    title: 'BEEE-02 · Superposition Theorem',
    subject: 'BEEE',
    benchType: 'breadboard',
    defaultCamera: 'breadboard',
    ...catalogInfo('BEEE-02'),
    formulaNote: 'I_R3(CH1, CH2) = I_R3(CH1 only, CH2=0V) + I_R3(CH2 only, CH1=0V)',
    initialPsu: {
      ch1: {
        powerOn: true,
        coarseV: 10,
        fineV: 0,
        currentLimitA: 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
      ch2: {
        powerOn: true,
        coarseV: 5,
        fineV: 0,
        currentLimitA: 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
    },
    initialDmm: { mode: 'DC_MA', socket: 'VOmA', fuseBlown: false },
    initialOptics: { ...DEFAULT_OPTICS, lampOn: false },
    components: [
      { id: 'R1', kind: 'resistor', pins: ['E10', 'E18'], resistanceOhms: 1000 },
      { id: 'R2', kind: 'resistor', pins: ['D26', 'D18'], resistanceOhms: 2200 },
      { id: 'R3', kind: 'resistor', pins: ['C18', 'C22'], resistanceOhms: 1500 },
    ],
    assistedWires: [
      { id: 'w-b02-1', from: 'PHY8240D:CH1+', to: 'A10', color: '#ef4444' },
      { id: 'w-b02-2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
      { id: 'w-b02-3', from: 'PHY8240D:CH2+', to: 'A26', color: '#f97316' },
      { id: 'w-b02-4', from: 'PHY8240D:CH2-', to: 'BOT-:26', color: '#1e293b' },
      { id: 'w-b02-5', from: 'A22', to: 'DMM:VOmA', color: '#ef4444' },
      { id: 'w-b02-6', from: 'DMM:COM', to: 'BOT-:22', color: '#1e293b' },
    ],
    schematicHints: [
      { id: 'PSU_CH1', x: 64, y: 120, orientation: 'V', label: 'V1 (CH1)' },
      { id: 'R1', x: 140, y: 58, orientation: 'H', label: 'R1 1k' },
      { id: 'R3', x: 205, y: 120, orientation: 'V', label: 'R3 1.5k' },
      { id: 'R2', x: 270, y: 58, orientation: 'H', label: 'R2 2.2k' },
      { id: 'PSU_CH2', x: 344, y: 120, orientation: 'V', label: 'V2 (CH2)' },
      { id: 'DMM1', x: 205, y: 174, orientation: 'V', label: 'mA' },
    ],
    plotSpec: {
      title: 'Center Branch Current vs CH1',
      xLabel: 'Source V_CH1 (V)',
      yLabel: 'I_R3 (mA)',
      xKey: 'psuCh1V',
      yKey: 'dmmValue',
    },
    guidedSteps: [
      {
        id: 'b02-supplies',
        title: 'Connect Dual Supplies CH1 & CH2',
        detail: 'Wire CH1+ -> A10, CH2+ -> A26, and both negative rails to BOT-.',
        requiredWires: [
          ['PHY8240D:CH1+', 'A10'],
          ['PHY8240D:CH1-', 'BOT-:5'],
          ['PHY8240D:CH2+', 'A26'],
          ['PHY8240D:CH2-', 'BOT-:26'],
        ],
      },
      {
        id: 'b02-ammeter',
        title: 'Insert DMM (mA) in series with R3',
        detail: 'Wire A22 -> DMM VΩmA and DMM COM -> BOT-:22 to measure center branch current.',
        requiredWires: [
          ['A22', 'DMM:VOmA'],
          ['DMM:COM', 'BOT-:22'],
        ],
      },
    ],
  },

  'BEEE-03': {
    id: 'BEEE-03',
    shortCode: 'BEEE-03',
    title: 'BEEE-03 · Thevenin Theorem',
    subject: 'BEEE',
    benchType: 'breadboard',
    defaultCamera: 'breadboard',
    ...catalogInfo('BEEE-03'),
    formulaNote: 'V_th = 5.00 V, R_th = 970 Ω  |  I_L = V_th / (R_th + R_L)',
    initialPsu: {
      ch1: {
        powerOn: true,
        coarseV: 10,
        fineV: 0,
        currentLimitA: 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
      ch2: {
        powerOn: false,
        coarseV: 0,
        fineV: 0,
        currentLimitA: 0.5,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
    },
    initialDmm: { mode: 'DC_VOLTS', socket: 'VOmA', fuseBlown: false },
    initialOptics: { ...DEFAULT_OPTICS, lampOn: false },
    components: [
      { id: 'R1', kind: 'resistor', pins: ['B8', 'B14'], resistanceOhms: 1000 },
      { id: 'R2', kind: 'resistor', pins: ['C14', 'BOT-:14'], resistanceOhms: 1000 },
      { id: 'R3', kind: 'resistor', pins: ['D14', 'D22'], resistanceOhms: 470 },
      { id: 'RL', kind: 'resistor', pins: ['E22', 'BOT-:22'], resistanceOhms: 1000 },
    ],
    assistedWires: [
      { id: 'w-b03-1', from: 'PHY8240D:CH1+', to: 'A8', color: '#ef4444' },
      { id: 'w-b03-2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
      { id: 'w-b03-3', from: 'A22', to: 'DMM:VOmA', color: '#ef4444' },
      { id: 'w-b03-4', from: 'DMM:COM', to: 'BOT-:22', color: '#1e293b' },
    ],
    variableLoadId: 'RL',
    schematicHints: [
      { id: 'PSU_CH1', x: 64, y: 120, orientation: 'V', label: 'CH1' },
      { id: 'R1', x: 132, y: 58, orientation: 'H', label: 'R1 1k' },
      { id: 'R2', x: 196, y: 120, orientation: 'V', label: 'R2 1k' },
      { id: 'R3', x: 256, y: 58, orientation: 'H', label: 'R3 470' },
      { id: 'RL', x: 318, y: 120, orientation: 'V', label: 'RL' },
      { id: 'DMM1', x: 368, y: 120, orientation: 'V', label: 'V' },
    ],
    plotSpec: {
      title: 'Load Voltage vs Load Resistance',
      xLabel: 'R_L (Ω)',
      yLabel: 'V_L (V)',
      xKey: 'loadOhms',
      yKey: 'dmmValue',
    },
    guidedSteps: [
      {
        id: 'b03-psu',
        title: 'Power Thevenin bridge input',
        detail: 'Connect PHY8240D CH1+ -> A8 and CH1- -> BOT-:5.',
        requiredWires: [
          ['PHY8240D:CH1+', 'A8'],
          ['PHY8240D:CH1-', 'BOT-:5'],
        ],
      },
      {
        id: 'b03-probe',
        title: 'Probe output across Load RL',
        detail: 'Connect DMM VΩmA -> A22 and DMM COM -> BOT-:22.',
        requiredWires: [
          ['A22', 'DMM:VOmA'],
          ['DMM:COM', 'BOT-:22'],
        ],
      },
    ],
  },

  'BEEE-04': {
    id: 'BEEE-04',
    shortCode: 'BEEE-04',
    title: 'BEEE-04 · Norton & Max Power Transfer',
    subject: 'BEEE',
    benchType: 'breadboard',
    defaultCamera: 'breadboard',
    ...catalogInfo('BEEE-04'),
    formulaNote: 'R_th = 670 Ω  |  P_L = V_L² / R_L peaks when R_L = R_th',
    initialPsu: {
      ch1: {
        powerOn: true,
        coarseV: 12,
        fineV: 0,
        currentLimitA: 1.0,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
      ch2: {
        powerOn: false,
        coarseV: 0,
        fineV: 0,
        currentLimitA: 0.5,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
    },
    initialDmm: { mode: 'DC_VOLTS', socket: 'VOmA', fuseBlown: false },
    initialOptics: { ...DEFAULT_OPTICS, lampOn: false },
    components: [
      { id: 'R1', kind: 'resistor', pins: ['B8', 'B16'], resistanceOhms: 680 },
      { id: 'R2', kind: 'resistor', pins: ['C16', 'BOT-:16'], resistanceOhms: 680 },
      { id: 'R3', kind: 'resistor', pins: ['D16', 'D24'], resistanceOhms: 330 },
      { id: 'RL', kind: 'resistor', pins: ['E24', 'BOT-:24'], resistanceOhms: 680 },
    ],
    assistedWires: [
      { id: 'w-b04-1', from: 'PHY8240D:CH1+', to: 'A8', color: '#ef4444' },
      { id: 'w-b04-2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
      { id: 'w-b04-3', from: 'A24', to: 'DMM:VOmA', color: '#ef4444' },
      { id: 'w-b04-4', from: 'DMM:COM', to: 'BOT-:24', color: '#1e293b' },
    ],
    variableLoadId: 'RL',
    schematicHints: [
      { id: 'PSU_CH1', x: 64, y: 120, orientation: 'V', label: 'CH1' },
      { id: 'R1', x: 132, y: 58, orientation: 'H', label: 'R1 680' },
      { id: 'R2', x: 196, y: 120, orientation: 'V', label: 'R2 680' },
      { id: 'R3', x: 256, y: 58, orientation: 'H', label: 'R3 330' },
      { id: 'RL', x: 318, y: 120, orientation: 'V', label: 'RL (var)' },
      { id: 'DMM1', x: 368, y: 120, orientation: 'V', label: 'V_L' },
    ],
    plotSpec: {
      title: 'Load Power Transfer Curve',
      xLabel: 'R_L (Ω)',
      yLabel: 'Load Power P_L (mW)',
      xKey: 'loadOhms',
      yKey: 'loadPowerMw',
    },
    guidedSteps: [
      {
        id: 'b04-psu',
        title: 'Energize network via CH1',
        detail: 'Connect PHY8240D CH1+ -> A8 and CH1- -> BOT-:5.',
        requiredWires: [
          ['PHY8240D:CH1+', 'A8'],
          ['PHY8240D:CH1-', 'BOT-:5'],
        ],
      },
      {
        id: 'b04-load',
        title: 'Measure Load Voltage across RL',
        detail: 'Connect DMM VΩmA -> A24 and DMM COM -> BOT-:24.',
        requiredWires: [
          ['A24', 'DMM:VOmA'],
          ['DMM:COM', 'BOT-:24'],
        ],
      },
    ],
  },

  'BEEE-09': {
    id: 'BEEE-09',
    shortCode: 'BEEE-09',
    title: 'BEEE-09 · Zener Diode Voltage Regulation',
    subject: 'BEEE',
    benchType: 'breadboard',
    defaultCamera: 'breadboard',
    ...catalogInfo('BEEE-09'),
    formulaNote: 'Reverse knee clamps V_Z ≈ 5.1 V for V_in > V_Z · (1 + R_s / R_L)',
    initialPsu: {
      ch1: {
        powerOn: true,
        coarseV: 9,
        fineV: 0,
        currentLimitA: 0.5,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
      ch2: {
        powerOn: false,
        coarseV: 0,
        fineV: 0,
        currentLimitA: 0.5,
        displayMode: 'VOLTS',
        refMode: 'INT',
        fuseBlown: false,
      },
    },
    initialDmm: { mode: 'DC_VOLTS', socket: 'VOmA', fuseBlown: false },
    initialOptics: { ...DEFAULT_OPTICS, lampOn: false },
    components: [
      { id: 'Rs', kind: 'resistor', pins: ['B8', 'B18'], resistanceOhms: 330 },
      { id: 'DZ1', kind: 'zener', pins: ['BOT-:18', 'C18'], zenerVoltageV: 5.1, zenerResistanceOhms: 5 },
      { id: 'RL', kind: 'resistor', pins: ['E18', 'BOT-:22'], resistanceOhms: 1000 },
    ],
    assistedWires: [
      { id: 'w-b09-1', from: 'PHY8240D:CH1+', to: 'A8', color: '#ef4444' },
      { id: 'w-b09-2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
      { id: 'w-b09-3', from: 'A18', to: 'DMM:VOmA', color: '#ef4444' },
      { id: 'w-b09-4', from: 'DMM:COM', to: 'BOT-:18', color: '#1e293b' },
    ],
    variableLoadId: 'RL',
    schematicHints: [
      { id: 'PSU_CH1', x: 66, y: 120, orientation: 'V', label: 'CH1' },
      { id: 'Rs', x: 152, y: 58, orientation: 'H', label: 'Rs 330' },
      { id: 'DZ1', x: 238, y: 120, orientation: 'V', label: 'Zener 5.1V' },
      { id: 'RL', x: 306, y: 120, orientation: 'V', label: 'RL 1k' },
      { id: 'DMM1', x: 368, y: 120, orientation: 'V', label: 'V_out' },
    ],
    plotSpec: {
      title: 'Zener Line Regulation (V_out vs V_in)',
      xLabel: 'Input V_CH1 (V)',
      yLabel: 'Regulated Output V_Z (V)',
      xKey: 'psuCh1V',
      yKey: 'dmmValue',
    },
    guidedSteps: [
      {
        id: 'b09-in',
        title: 'Connect CH1 input across series Rs',
        detail: 'Wire PHY8240D CH1+ -> A8 and CH1- -> BOT-:5.',
        requiredWires: [
          ['PHY8240D:CH1+', 'A8'],
          ['PHY8240D:CH1-', 'BOT-:5'],
        ],
      },
      {
        id: 'b09-vout',
        title: 'Probe regulated output across Zener & RL',
        detail: 'Wire DMM VΩmA -> A18 and DMM COM -> BOT-:18.',
        requiredWires: [
          ['A18', 'DMM:VOmA'],
          ['DMM:COM', 'BOT-:18'],
        ],
      },
    ],
  },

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
      { id: 'R1', kind: 'resistor', pins: ['B10', 'B18'], resistanceOhms: 1000 },
      { id: 'R2', kind: 'resistor', pins: ['C18', 'BOT-:18'], resistanceOhms: 1000 },
    ],
    assistedWires: [
      { id: 'w-free-1', from: 'PHY8240D:CH1+', to: 'A10', color: '#ef4444' },
      { id: 'w-free-2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
      { id: 'w-free-3', from: 'A18', to: 'DMM:VOmA', color: '#ef4444' },
      { id: 'w-free-4', from: 'DMM:COM', to: 'BOT-:18', color: '#1e293b' },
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
  'AP-07',
  'BEEE-02',
  'BEEE-03',
  'BEEE-04',
  'BEEE-09',
  'FREESTYLE',
];
