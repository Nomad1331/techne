import { describe, expect, it } from 'vitest';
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
  COMMUNITY_SCHEMA_VERSION,
  exportPresetToJson,
  type PracticalBenchPreset,
  validateCommunityPreset,
} from '../src/index.js';

const ALL_34_PRESETS: PracticalBenchPreset[] = [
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
];

const VALID_CUSTOM_BREADBOARD = {
  schemaVersion: COMMUNITY_SCHEMA_VERSION,
  id: 'COMM-VDIV-01',
  shortCode: 'CUSTOM-01',
  title: 'Loaded Voltage Divider Study',
  subject: 'BEEE',
  benchType: 'breadboard',
  defaultCamera: 'breadboard',
  videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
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
    { id: 'w1', from: 'PHY8240D:CH1+', to: 'TOP+:5', color: '#ef4444' },
    { id: 'w2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
    { id: 'w3', from: 'A10', to: 'DMM:VOmA', color: '#f59e0b' },
    { id: 'w4', from: 'BOT-:10', to: 'DMM:COM', color: '#1e293b' },
  ],
  variableLoadId: 'RL',
  schematicHints: [{ id: 'R1', x: 180, y: 120, orientation: 'H' }],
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
      title: 'Measure loaded divider node',
      detail: 'Set CH1 = 10 V and verify DMM reads V_out across R2 || RL.',
      requiredWires: [['A10', 'DMM:VOmA']],
    },
  ],
};

describe('Community Experiment JSON Schema Validator', () => {
  it('PASS: round-trips all 34 built-in practical presets cleanly', () => {
    expect(ALL_34_PRESETS).toHaveLength(34);
    for (const preset of ALL_34_PRESETS) {
      const json = exportPresetToJson(preset);
      const res = validateCommunityPreset(json);
      if (!res.ok) {
        throw new Error(`${preset.id} failed round-trip validation: ${res.errors.join('; ')}`);
      }
      expect(res.preset.id).toBe(preset.id);
      expect(res.preset.benchType).toBe(preset.benchType);
      expect(res.metadata.schemaVersion).toBe('1.0');
    }
  });

  it('PASS: validates custom community breadboard JSON fixture', () => {
    const res = validateCommunityPreset(JSON.stringify(VALID_CUSTOM_BREADBOARD));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.preset.id).toBe('COMM-VDIV-01');
      expect(res.preset.components).toHaveLength(3);
      expect(res.preset.variableLoadId).toBe('RL');
      expect(res.metadata.videoUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }
  });

  it('PASS: validates custom community cantilever beam fixture', () => {
    const beamDoc = {
      schemaVersion: '1.0',
      id: 'COMM-CANTILEVER-01',
      shortCode: 'CANT-1',
      title: 'Cantilever End-Load Check',
      subject: 'AMRD',
      benchType: 'mech_beam',
      formulaNote: 'RA = W, MA = W * L (hogging at fixed wall)',
      components: [],
      assistedWires: [],
      plotSpec: {
        title: 'Support Moment vs Load',
        xLabel: 'Input',
        yLabel: 'Reaction',
        xKey: 'psuCh1V',
        yKey: 'dmmValue',
      },
      initialMechBeam: {
        lengthM: 3,
        supportStyle: 'cantilever',
        supportAXM: 0,
        supportBXM: 3,
        pointLoads: [{ id: 'W1', magnitudeN: 150, xM: 2.5, angleDeg: 90 }],
        udlEnabled: false,
        udlStartM: 0,
        udlEndM: 3,
        udlStartNpm: 0,
        udlEndNpm: 0,
        appliedMomentNm: 0,
        appliedMomentXM: 1.5,
      },
    };
    const res = validateCommunityPreset(beamDoc);
    expect(res.ok).toBe(true);
  });

  it('PASS: validates custom community 2-link planar robot arm fixture', () => {
    const robotDoc = {
      schemaVersion: '1.0',
      id: 'COMM-RR-ARM',
      shortCode: 'RR-ARM',
      title: '2-DOF Planar RR Arm',
      subject: 'AMRD',
      benchType: 'mech_robot_dh',
      formulaNote: 'x = a1 cos(t1) + a2 cos(t1+t2), y = a1 sin(t1) + a2 sin(t1+t2)',
      components: [],
      plotSpec: {
        title: 'Reach vs Joint Angle',
        xLabel: 'theta1',
        yLabel: 'Reach (m)',
        xKey: 'psuCh1V',
        yKey: 'dmmValue',
      },
      initialMechRobot: {
        presetId: 'planar_2r',
        rows: [
          { id: 'J1', jointType: 'R', aM: 0.4, alphaDeg: 0, dM: 0.15, thetaDeg: 30 },
          { id: 'J2', jointType: 'R', aM: 0.3, alphaDeg: 0, dM: 0, thetaDeg: 45 },
        ],
        showFrames: true,
        showTrace: true,
        ikTarget: { x: 0.45, y: 0.4, z: 0.15, rollDeg: 0, pitchDeg: 0, yawDeg: 0, useOrientation: false },
        animSeq: 0,
      },
    };
    const res = validateCommunityPreset(robotDoc);
    expect(res.ok).toBe(true);
  });

  it('KNOWN-BAD-RED: rejects malformed JSON syntax and non-object roots', () => {
    expect(validateCommunityPreset('{bad json')).toMatchObject({ ok: false });
    expect(validateCommunityPreset('[]')).toMatchObject({ ok: false });
    expect(validateCommunityPreset(null)).toMatchObject({ ok: false });
  });

  it('KNOWN-BAD-RED: rejects wrong schemaVersion, prototype pollution keys, and unsafe URLs', () => {
    const wrongVer = validateCommunityPreset({ ...VALID_CUSTOM_BREADBOARD, schemaVersion: '2.0' });
    expect(wrongVer.ok).toBe(false);

    const protoInject = validateCommunityPreset(
      '{"schemaVersion":"1.0","id":"BAD-1","shortCode":"B1","title":"t","subject":"BEEE","benchType":"breadboard","formulaNote":"f","components":[],"plotSpec":{"title":"p","xLabel":"x","yLabel":"y","xKey":"psuCh1V","yKey":"dmmValue"},"__proto__":{"polluted":true}}',
    );
    expect(protoInject.ok).toBe(false);

    const reservedId = validateCommunityPreset({ ...VALID_CUSTOM_BREADBOARD, id: 'constructor' });
    expect(reservedId.ok).toBe(false);

    const reservedCompId = validateCommunityPreset({
      ...VALID_CUSTOM_BREADBOARD,
      components: [{ id: 'DMM1', kind: 'resistor', pins: ['A10', 'B10'], resistanceOhms: 100 }],
      variableLoadId: undefined,
    });
    expect(reservedCompId.ok).toBe(false);

    // Depth > 16 nested __proto__ injection must still be caught cleanly
    let deepObj: Record<string, unknown> = { extra: 1 };
    Object.defineProperty(deepObj, '__proto__', { value: { pwned: true }, enumerable: true });
    for (let d = 0; d < 20; d += 1) {
      deepObj = { nested: deepObj };
    }
    const deepProto = validateCommunityPreset({ ...VALID_CUSTOM_BREADBOARD, initialMechCodeVector: deepObj });
    expect(deepProto.ok).toBe(false);

    const xssUrl = validateCommunityPreset({
      ...VALID_CUSTOM_BREADBOARD,
      videoUrl: 'javascript:alert(document.cookie)',
    });
    expect(xssUrl.ok).toBe(false);
    if (!xssUrl.ok) {
      expect(xssUrl.errors.some((e) => e.includes('protocol'))).toBe(true);
    }
  });

  it('KNOWN-BAD-RED: rejects invalid terminal coordinates, negative resistance, and bad benchType', () => {
    const badHole = validateCommunityPreset({
      ...VALID_CUSTOM_BREADBOARD,
      components: [{ id: 'R1', kind: 'resistor', pins: ['Z99', 'B10'], resistanceOhms: 100 }],
      variableLoadId: undefined,
    });
    expect(badHole.ok).toBe(false);

    const negResistor = validateCommunityPreset({
      ...VALID_CUSTOM_BREADBOARD,
      components: [{ id: 'R1', kind: 'resistor', pins: ['A10', 'B10'], resistanceOhms: -50 }],
      variableLoadId: undefined,
    });
    expect(negResistor.ok).toBe(false);

    const unknownBench = validateCommunityPreset({
      ...VALID_CUSTOM_BREADBOARD,
      benchType: 'quantum_collider',
    });
    expect(unknownBench.ok).toBe(false);
  });

  it('KNOWN-BAD-RED: rejects specialized benchType missing or partial domain blocks & bad zero optional component params', () => {
    const missingBeamBlock = validateCommunityPreset({
      schemaVersion: '1.0',
      id: 'BAD-BEAM',
      shortCode: 'BB1',
      title: 'Broken Beam',
      subject: 'AMRD',
      benchType: 'mech_beam',
      formulaNote: 'RA + RB = W',
      components: [],
      plotSpec: {
        title: 'Beam Check',
        xLabel: 'x',
        yLabel: 'y',
        xKey: 'psuCh1V',
        yKey: 'dmmValue',
      },
    });
    expect(missingBeamBlock.ok).toBe(false);

    const partialMicroscope = validateCommunityPreset({
      schemaVersion: '1.0',
      id: 'BAD-SCOPE',
      shortCode: 'BS1',
      title: 'Partial Microscope',
      subject: 'AP',
      benchType: 'optics_microscope',
      formulaNote: 't = lambda * L / (2 * beta)',
      components: [],
      plotSpec: { title: 't', xLabel: 'x', yLabel: 'y', xKey: 'psuCh1V', yKey: 'dmmValue' },
      initialMicroscope: { wavelengthNm: 589 },
    });
    expect(partialMicroscope.ok).toBe(false);

    const badZeroOptional = validateCommunityPreset({
      ...VALID_CUSTOM_BREADBOARD,
      components: [
        ...VALID_CUSTOM_BREADBOARD.components,
        { id: 'Q1', kind: 'bjt_npn', pins: ['C10', 'C11', 'C12'], betaF: 100, earlyVoltageV: 0 },
      ],
    });
    expect(badZeroOptional.ok).toBe(false);
  });

  it('PASS: accepts up to 250V HV PSU channels and trims external pin whitespace', () => {
    const hvDoc = validateCommunityPreset({
      ...VALID_CUSTOM_BREADBOARD,
      initialCh1V: 220,
      components: [{ id: 'R1', kind: 'resistor', pins: [' A10 ', ' B10 '], resistanceOhms: 1000 }],
      assistedWires: [{ id: 'w1', from: ' PHY8240D:CH1+ ', to: ' A10 ' }],
      variableLoadId: undefined,
    });
    expect(hvDoc.ok).toBe(true);
    if (hvDoc.ok) {
      expect(hvDoc.preset.initialCh1V).toBe(220);
      expect(hvDoc.preset.components[0].pins).toEqual(['A10', 'B10']);
    }
  });

  it('PASS: enforces realistic <=5-hole same-half matrix component spans across all BEEE breadboard presets', () => {
    const parseMatrixPin = (pin: string) => {
      const m = pin.trim().toUpperCase().match(/^([A-J])(\d{1,3})$/);
      if (!m) return null;
      return { row: m[1], col: Number(m[2]), topHalf: m[1] <= 'E' };
    };
    const validateBeeePresetLeads = (preset: PracticalBenchPreset) => {
      for (const comp of preset.components) {
        const parsed = comp.pins.map(parseMatrixPin);
        if (parsed.some((p) => p === null)) return `${comp.id} uses non-matrix/rail pin ${comp.pins.join(',')}`;
        const list = parsed as Array<{ row: string; col: number; topHalf: boolean }>;
        const half = list[0].topHalf;
        if (list.some((p) => p.topHalf !== half)) return `${comp.id} crosses DIP trench`;
        const cols = list.map((p) => p.col);
        const span = Math.max(...cols) - Math.min(...cols);
        if (span > 5) return `${comp.id} spans ${span} cols (> 5 holes)`;
      }
      return null;
    };

    const bbPresets = [
      BEEE_01_SAFETY_INSTRUMENTS,
      BEEE_02_SUPERPOSITION,
      BEEE_03_THEVENIN,
      BEEE_04_NORTON_MPT,
      BEEE_09_ZENER,
      BEEE_10_CE_AMPLIFIER,
      BEEE_11_CROSSCHECK,
    ];
    for (const p of bbPresets) {
      expect(validateBeeePresetLeads(p), `Lead violation in ${p.id}`).toBeNull();
    }

    // KNOWN-BAD-RED: catch legacy Zener directly spanning from upper matrix to ground bus rail
    const legacyBadZener: PracticalBenchPreset = {
      ...BEEE_09_ZENER,
      components: [{ id: 'DZ1', kind: 'zener', pins: ['BOT-:18', 'C18'], zenerVoltageV: 5.1 }],
    };
    expect(validateBeeePresetLeads(legacyBadZener)).toContain('non-matrix/rail pin');
  });
});
