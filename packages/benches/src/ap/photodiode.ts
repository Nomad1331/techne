import type { PracticalBenchPreset } from '../types.js';

export const AP_07_PHOTODIODE: PracticalBenchPreset = {
  id: 'AP-07',
  shortCode: 'AP-07',
  title: 'AP-07 · Photodiode I-V Characteristics',
  subject: 'AP',
  benchType: 'optics',
  defaultCamera: 'optics',
  formulaNote: 'I_rev = I_dark + R(λ) · E_eff · A_pd  (μA)',
  initialCh1V: 3,
  initialCh2V: 0,
  ch2PowerOn: false,
  initialDmmMode: 'DC_UA',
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
};
