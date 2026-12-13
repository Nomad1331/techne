import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../src/data/experiments.js';
import {
  buildObservationsCsv,
  decodePresetShareHash,
  encodePresetShareHash,
  SAMPLE_COMMUNITY_EXPERIMENT_JSON,
} from '../src/lab/exportUtils.js';

describe('Observation CSV Export & Share Hash', () => {
  it('PASS: exports CSV rows and neutralizes spreadsheet formula prefixes', () => {
    const csv = buildObservationsCsv(EXPERIMENTS['BEEE-01'], [
      {
        id: 1,
        timestamp: '10:00:00',
        experimentId: 'BEEE-01',
        psuCh1V: 5,
        psuCh2V: 0,
        dmmMode: 'DC_VOLTS',
        dmmValue: 3.1416,
        dmmUnit: 'V',
        wavelengthLabel: '=CMD|calc',
        loadOhms: 1000,
        loadPowerMw: 9.87,
        frequencyHz: null,
      },
    ]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('practical_id,practical_title,row_num,psu_ch1_v');
    expect(lines[1]).toContain('BEEE-01');
    expect(lines[1]).toContain("'=CMD|calc");
    expect(lines[1]).not.toContain(',=CMD|calc');
  });

  it('KNOWN-BAD-RED / SECURITY: neutralizes leading spaces and newline formula payloads in CSV', () => {
    const csv = buildObservationsCsv(EXPERIMENTS['BEEE-01'], [
      {
        id: 2,
        timestamp: '10:00:01',
        experimentId: 'BEEE-01',
        psuCh1V: 5,
        psuCh2V: 0,
        dmmMode: 'DC_VOLTS',
        dmmValue: 1,
        dmmUnit: 'V',
        wavelengthLabel: '\n=1+1',
        loadOhms: null,
        loadPowerMw: null,
      },
      {
        id: 3,
        timestamp: '10:00:02',
        experimentId: 'BEEE-01',
        psuCh1V: 5,
        psuCh2V: 0,
        dmmMode: 'DC_VOLTS',
        dmmValue: 1,
        dmmUnit: 'V',
        wavelengthLabel: '  =HYPERLINK("http://bad")',
        loadOhms: null,
        loadPowerMw: null,
      },
    ]);
    expect(csv).toContain(`"'\n=1+1"`);
    expect(csv).toContain(`"'  =HYPERLINK`);
  });

  it('PASS: round-trips Unicode presets cleanly through #preset= share hash', () => {
    const withUnicode = SAMPLE_COMMUNITY_EXPERIMENT_JSON.replace('V_out', 'V_out (λ=525nm, Ω)');
    const hash = encodePresetShareHash(withUnicode);
    expect(hash.startsWith('#preset=')).toBe(true);
    const decoded = decodePresetShareHash(hash);
    expect(decoded).toBe(withUnicode);
  });

  it('KNOWN-BAD-RED: ignores invalid share hashes safely', () => {
    expect(decodePresetShareHash('')).toBeNull();
    expect(decodePresetShareHash('#other=123')).toBeNull();
    expect(decodePresetShareHash('#preset=%%%not_base64%%%')).toBeNull();
  });
});
