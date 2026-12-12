import type { PracticalBenchPreset } from '../types.js';

export const BEEE_02_SUPERPOSITION: PracticalBenchPreset = {
  id: 'BEEE-02',
  shortCode: 'BEEE-02',
  title: 'BEEE-02 · Superposition Theorem',
  subject: 'BEEE',
  benchType: 'breadboard',
  defaultCamera: 'breadboard',
  formulaNote: 'I_R3(CH1, CH2) = I_R3(CH1 only, CH2=0V) + I_R3(CH2 only, CH1=0V)',
  initialCh1V: 10,
  initialCh2V: 5,
  ch2PowerOn: true,
  initialDmmMode: 'DC_MA',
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
};

export const BEEE_03_THEVENIN: PracticalBenchPreset = {
  id: 'BEEE-03',
  shortCode: 'BEEE-03',
  title: 'BEEE-03 · Thevenin Theorem',
  subject: 'BEEE',
  benchType: 'breadboard',
  defaultCamera: 'breadboard',
  formulaNote: 'V_th = 5.00 V, R_th = 970 Ω  |  I_L = V_th / (R_th + R_L)',
  initialCh1V: 10,
  initialCh2V: 0,
  ch2PowerOn: false,
  initialDmmMode: 'DC_VOLTS',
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
    { id: 'PSU_CH1', x: 52, y: 120, orientation: 'V', label: 'CH1' },
    { id: 'R1', x: 116, y: 58, orientation: 'H', label: 'R1 1k' },
    { id: 'R2', x: 180, y: 120, orientation: 'V', label: 'R2 1k' },
    { id: 'R3', x: 242, y: 58, orientation: 'H', label: 'R3 470' },
    { id: 'RL', x: 302, y: 120, orientation: 'V', label: 'RL' },
    { id: 'DMM1', x: 382, y: 120, orientation: 'V', label: 'V' },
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
};

export const BEEE_04_NORTON_MPT: PracticalBenchPreset = {
  id: 'BEEE-04',
  shortCode: 'BEEE-04',
  title: 'BEEE-04 · Norton & Max Power Transfer',
  subject: 'BEEE',
  benchType: 'breadboard',
  defaultCamera: 'breadboard',
  formulaNote: 'R_th = 670 Ω  |  P_L = V_L² / R_L peaks when R_L = R_th',
  initialCh1V: 12,
  initialCh2V: 0,
  ch2PowerOn: false,
  initialDmmMode: 'DC_VOLTS',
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
    { id: 'PSU_CH1', x: 52, y: 120, orientation: 'V', label: 'CH1' },
    { id: 'R1', x: 116, y: 58, orientation: 'H', label: 'R1 680' },
    { id: 'R2', x: 180, y: 120, orientation: 'V', label: 'R2 680' },
    { id: 'R3', x: 242, y: 58, orientation: 'H', label: 'R3 330' },
    { id: 'RL', x: 302, y: 120, orientation: 'V', label: 'RL' },
    { id: 'DMM1', x: 382, y: 120, orientation: 'V', label: 'V_L' },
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
};

export const BEEE_09_ZENER: PracticalBenchPreset = {
  id: 'BEEE-09',
  shortCode: 'BEEE-09',
  title: 'BEEE-09 · Zener Diode Voltage Regulation',
  subject: 'BEEE',
  benchType: 'breadboard',
  defaultCamera: 'breadboard',
  formulaNote: 'Reverse knee clamps V_Z ≈ 5.1 V for V_in > V_Z · (1 + R_s / R_L)',
  initialCh1V: 9,
  initialCh2V: 0,
  ch2PowerOn: false,
  initialDmmMode: 'DC_VOLTS',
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
};
