import type { ExperimentSpec } from '../data/experiments.js';
import type { ObservationRow } from '../store/labStore.js';

function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw) : '';
  }
  const str = String(raw);
  // Guard spreadsheet formula injection even when prefixed by whitespace/newlines
  const safe = /(?:^[\s\u0000-\u001f]*[=+\-@]|[\r\n][\t\r ]*[=+\-@])/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildObservationsCsv(spec: ExperimentSpec, rows: ObservationRow[]): string {
  const header = [
    'practical_id',
    'practical_title',
    'row_num',
    'psu_ch1_v',
    'psu_ch2_v',
    'dmm_mode',
    'reading',
    'unit',
    'load_ohms',
    'load_power_mw',
    'frequency_hz',
    'condition',
    'timestamp',
  ].join(',');

  const lines = rows.map((row, idx) =>
    [
      escapeCsvCell(spec.id),
      escapeCsvCell(spec.title),
      escapeCsvCell(idx + 1),
      escapeCsvCell(Number(row.psuCh1V.toFixed(4))),
      escapeCsvCell(Number(row.psuCh2V.toFixed(4))),
      escapeCsvCell(row.dmmMode),
      escapeCsvCell(Number(row.dmmValue.toFixed(4))),
      escapeCsvCell(row.dmmUnit),
      escapeCsvCell(row.loadOhms),
      escapeCsvCell(row.loadPowerMw !== null ? Number(row.loadPowerMw.toFixed(4)) : null),
      escapeCsvCell(row.frequencyHz ?? null),
      escapeCsvCell(row.wavelengthLabel),
      escapeCsvCell(row.timestamp),
    ].join(','),
  );

  return [header, ...lines].join('\r\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function encodePresetShareHash(jsonStr: string): string {
  const bytes = new TextEncoder().encode(jsonStr);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `#preset=${b64url}`;
}

export const MAX_SHARE_HASH_CHARS = 131072;

export function decodePresetShareHash(hash: string): string | null {
  if (!hash.startsWith('#preset=')) return null;
  const payload = hash.slice('#preset='.length).trim();
  if (!payload || payload.length > MAX_SHARE_HASH_CHARS) return null;
  try {
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((payload.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export const SAMPLE_COMMUNITY_EXPERIMENT_JSON = JSON.stringify(
  {
    schemaVersion: '1.0',
    id: 'COMM-VDIV-01',
    shortCode: 'VDIV-01',
    title: 'Loaded Voltage Divider Study',
    subject: 'BEEE',
    benchType: 'breadboard',
    defaultCamera: 'breadboard',
    videoUrl: 'https://www.youtube.com/',
    formulaNote: 'V_out = V_in * (R2 || RL) / (R1 + (R2 || RL))',
    initialCh1V: 10,
    initialCh1PowerOn: true,
    initialCh2V: 0,
    ch2PowerOn: false,
    initialDmmMode: 'DC_VOLTS',
    components: [
      { id: 'R1', kind: 'resistor', pins: ['TOP+:10', 'B10'], resistanceOhms: 1000 },
      { id: 'R2', kind: 'resistor', pins: ['D10', 'BOT-:10'], resistanceOhms: 1000 },
      { id: 'RL', kind: 'resistor', pins: ['E10', 'BOT-:12'], resistanceOhms: 2200 },
    ],
    assistedWires: [
      { id: 'w-comm-1', from: 'PHY8240D:CH1+', to: 'TOP+:5', color: '#ef4444' },
      { id: 'w-comm-2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
      { id: 'w-comm-3', from: 'A10', to: 'DMM:VOmA', color: '#f59e0b' },
      { id: 'w-comm-4', from: 'BOT-:10', to: 'DMM:COM', color: '#1e293b' },
    ],
    variableLoadId: 'RL',
    schematicHints: [
      { id: 'R1', x: 170, y: 120, orientation: 'H' },
      { id: 'R2', x: 255, y: 180, orientation: 'V' },
      { id: 'RL', x: 345, y: 180, orientation: 'V' },
    ],
    plotSpec: {
      title: 'V_out vs Supply Voltage',
      xLabel: 'CH1 Voltage (V)',
      yLabel: 'V_out (V)',
      xKey: 'psuCh1V',
      yKey: 'dmmValue',
    },
    guidedSteps: [
      {
        id: 'step-1',
        title: 'Wire PHY 8240D CH1+ to TOP+ rail and CH1- to BOT- GND',
        detail: 'Powers the loaded voltage divider at node R1 top.',
        requiredWires: [
          ['PHY8240D:CH1+', 'TOP+:5'],
          ['PHY8240D:CH1-', 'BOT-:5'],
        ],
      },
      {
        id: 'step-2',
        title: 'Probe Divider Junction A10 with DMM',
        detail: 'Observe loaded node voltage across R2 || RL.',
        requiredWires: [
          ['A10', 'DMM:VOmA'],
          ['BOT-:10', 'DMM:COM'],
        ],
      },
    ],
  },
  null,
  2,
);
