import {
  type CircuitComponent,
  type DmmMode,
  type JumperWire,
  type TerminalRef,
  createDefaultBenchRegistry,
  isValidBenchTerminal,
} from '@techne/engine';
import type { BenchType, PracticalBenchId, PracticalBenchPreset } from './types.js';

export const COMMUNITY_SCHEMA_VERSION = '1.0' as const;

export interface CommunityMetadata {
  schemaVersion: typeof COMMUNITY_SCHEMA_VERSION;
  manualTitle: string;
  videoUrl: string;
  videoTitle: string;
}

export interface CommunityExperimentDocument extends Omit<PracticalBenchPreset, 'id'> {
  schemaVersion: typeof COMMUNITY_SCHEMA_VERSION;
  id: string;
  manualTitle?: string;
  videoUrl?: string;
  videoTitle?: string;
}

export type CommunityValidationResult =
  | {
      ok: true;
      preset: PracticalBenchPreset;
      metadata: CommunityMetadata;
      warnings: string[];
    }
  | {
      ok: false;
      errors: string[];
    };

const VALID_SUBJECTS = new Set<PracticalBenchPreset['subject']>(['AP', 'BEEE', 'AMRD', 'SANDBOX']);

const VALID_BENCH_TYPES = new Set<BenchType>([
  'optics',
  'optics_microscope',
  'optics_laser',
  'optics_planck',
  'sensor_pt100',
  'sensor_hall',
  'sensor_ultrasonic',
  'em_sem',
  'em_tem',
  'breadboard',
  'ac_rlc',
  'three_phase',
  'transformer',
  'dc_machine',
  'mech_force_table',
  'mech_force_board',
  'mech_nonconcurrent',
  'mech_bell_crank',
  'mech_jib_crane',
  'mech_beam',
  'mech_friction',
  'mech_restitution',
  'mech_robot_dh',
  'mech_code_vector',
  'mech_code_beam',
]);

const VALID_CAMERAS = new Set<PracticalBenchPreset['defaultCamera']>([
  'overview',
  'breadboard',
  'psu',
  'optics',
  'dmm',
  'ac_bench',
  'mech_rig',
  'mech_top',
]);

const VALID_DMM_MODES = new Set<DmmMode>([
  'OFF',
  'DC_VOLTS',
  'AC_VOLTS',
  'DC_UA',
  'DC_MA',
  'DC_10A',
  'OHMS',
  'DIODE',
]);

const VALID_COMPONENT_KINDS = new Set<CircuitComponent['kind']>([
  'resistor',
  'capacitor',
  'inductor',
  'dc_voltage_source',
  'dc_current_source',
  'diode',
  'zener',
  'photodiode',
  'bjt_npn',
  'mosfet_n',
  'dmm',
  'switch',
]);

const VALID_PLOT_X_KEYS = new Set<PracticalBenchPreset['plotSpec']['xKey']>([
  'psuCh1V',
  'loadOhms',
  'wavelengthNm',
  'irradiance',
  'frequencyHz',
]);

const VALID_PLOT_Y_KEYS = new Set<PracticalBenchPreset['plotSpec']['yKey']>(['dmmValue', 'loadPowerMw']);
const VALID_OPTICS_FILTERS = new Set(['405', '470', '525', '590', '635', '850', 'dark']);
const RESERVED_COMPONENT_IDS = new Set(['PSU_CH1', 'PSU_CH2', 'FGEN', 'DMM1']);
const FORBIDDEN_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'toLocaleString',
  'isPrototypeOf',
  'propertyIsEnumerable',
]);
const PROTOTYPE_SCAN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.*-]{1,47}$/;

const DOMAIN_CONFIG_KEYS = [
  'initialFgen',
  'initialOptics',
  'initialAcRlc',
  'initialThreePhase',
  'initialTransformer',
  'initialDcMachine',
  'initialMicroscope',
  'initialLaser',
  'initialPlanck',
  'initialPt100',
  'initialHall',
  'initialUltrasonic',
  'initialElectronScope',
  'initialMechForceRig',
  'initialMechBellCrank',
  'initialMechJibCrane',
  'initialMechBeam',
  'initialMechFriction',
  'initialMechRestitution',
  'initialMechRobot',
  'initialMechCodeVector',
  'initialMechCodeBeam',
] as const;

const BENCH_TO_PRIMARY_KEY: Partial<Record<BenchType, (typeof DOMAIN_CONFIG_KEYS)[number]>> = {
  optics: 'initialOptics',
  ac_rlc: 'initialAcRlc',
  three_phase: 'initialThreePhase',
  transformer: 'initialTransformer',
  dc_machine: 'initialDcMachine',
  optics_microscope: 'initialMicroscope',
  optics_laser: 'initialLaser',
  optics_planck: 'initialPlanck',
  sensor_pt100: 'initialPt100',
  sensor_hall: 'initialHall',
  sensor_ultrasonic: 'initialUltrasonic',
  em_sem: 'initialElectronScope',
  em_tem: 'initialElectronScope',
  mech_force_table: 'initialMechForceRig',
  mech_force_board: 'initialMechForceRig',
  mech_nonconcurrent: 'initialMechForceRig',
  mech_bell_crank: 'initialMechBellCrank',
  mech_jib_crane: 'initialMechJibCrane',
  mech_beam: 'initialMechBeam',
  mech_friction: 'initialMechFriction',
  mech_restitution: 'initialMechRestitution',
  mech_robot_dh: 'initialMechRobot',
  mech_code_vector: 'initialMechCodeVector',
  mech_code_beam: 'initialMechCodeBeam',
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function findForbiddenKeyIterative(root: unknown): string | null {
  const stack: Array<{ val: unknown; path: string; depth: number }> = [{ val: root, path: 'root', depth: 0 }];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.depth > 256) {
      return `${current.path}: nesting depth exceeds 256 levels`;
    }
    const val = current.val;
    if (val === null || typeof val !== 'object') continue;
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i += 1) {
        stack.push({ val: val[i], path: `${current.path}[${i}]`, depth: current.depth + 1 });
      }
      continue;
    }
    const obj = val as Record<string, unknown>;
    for (const key of Object.getOwnPropertyNames(obj)) {
      if (PROTOTYPE_SCAN_KEYS.has(key)) {
        return `${current.path}.${key}`;
      }
      stack.push({ val: obj[key], path: `${current.path}.${key}`, depth: current.depth + 1 });
    }
  }
  return null;
}

function readReqString(obj: Record<string, unknown>, field: string, maxLen: number, errors: string[]): string {
  const val = Object.hasOwn(obj, field) ? obj[field] : undefined;
  if (typeof val !== 'string' || !val.trim()) {
    errors.push(`"${field}" must be a non-empty string`);
    return '';
  }
  const trimmed = val.trim();
  if (trimmed.length > maxLen) {
    errors.push(`"${field}" exceeds maximum length of ${maxLen} characters`);
  }
  return trimmed;
}

function readOptString(
  obj: Record<string, unknown>,
  field: string,
  fallback: string,
  maxLen: number,
  errors: string[],
): string {
  if (!Object.hasOwn(obj, field) || obj[field] === undefined) return fallback;
  if (typeof obj[field] !== 'string' || !obj[field].trim()) {
    errors.push(`"${field}" must be a non-empty string when provided`);
    return fallback;
  }
  const trimmed = obj[field].trim();
  if (trimmed.length > maxLen) errors.push(`"${field}" exceeds maximum length of ${maxLen} characters`);
  return trimmed;
}

function readFiniteInRange(
  value: unknown,
  label: string,
  min: number,
  max: number,
  errors: string[],
  strictMin = false,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${label} must be a finite number`);
    return min;
  }
  if ((strictMin && value <= min) || (!strictMin && value < min) || value > max) {
    const comparator = strictMin ? `> ${min}` : `>= ${min}`;
    errors.push(`${label} must be ${comparator} and <= ${max} (got ${value})`);
  }
  return value;
}

function readOptFiniteInRange(
  obj: Record<string, unknown>,
  field: string,
  label: string,
  min: number,
  max: number,
  errors: string[],
  strictMin = false,
): void {
  if (Object.hasOwn(obj, field) && obj[field] !== undefined) {
    readFiniteInRange(obj[field], label, min, max, errors, strictMin);
  }
}

function readBool(obj: Record<string, unknown>, field: string, label: string, errors: string[]): boolean {
  const val = Object.hasOwn(obj, field) ? obj[field] : undefined;
  if (typeof val !== 'boolean') {
    errors.push(`${label} must be a boolean`);
    return false;
  }
  return val;
}

function readEnum<T extends string>(
  obj: Record<string, unknown>,
  field: string,
  label: string,
  allowed: readonly T[],
  errors: string[],
): void {
  const val = Object.hasOwn(obj, field) ? obj[field] : undefined;
  if (typeof val !== 'string' || !(allowed as readonly string[]).includes(val)) {
    errors.push(`${label} must be one of: ${allowed.join(', ')}`);
  }
}

function validateSafeHttpUrl(rawUrl: string, errors: string[]): string {
  const trimmed = rawUrl.trim();
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (!schemeMatch) {
    errors.push(`"videoUrl" must include an https:// or http:// scheme`);
    return 'https://www.youtube.com/';
  }
  const scheme = schemeMatch[1].toLowerCase();
  if (scheme !== 'https' && scheme !== 'http') {
    errors.push(`"videoUrl" protocol must be https: or http: (got "${scheme}:")`);
    return 'https://www.youtube.com/';
  }
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[^\s<>"{}|\\^`[\]]*)?$/i.test(trimmed)) {
    errors.push(`"videoUrl" is not a valid URL`);
    return 'https://www.youtube.com/';
  }
  return trimmed;
}

function validateForceArray(raw: unknown, prefix: string, errors: string[]): void {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(`${prefix} must be a non-empty array`);
    return;
  }
  for (let i = 0; i < raw.length; i += 1) {
    const f = raw[i];
    if (!isPlainObject(f)) {
      errors.push(`${prefix}[${i}] must be an object`);
      continue;
    }
    readReqString(f, 'id', 48, errors);
    readReqString(f, 'label', 64, errors);
    readFiniteInRange(f.magnitudeN, `${prefix}[${i}].magnitudeN`, 0, 100000, errors);
    readFiniteInRange(f.angleDeg, `${prefix}[${i}].angleDeg`, -720, 720, errors);
    readFiniteInRange(f.xM, `${prefix}[${i}].xM`, -100, 100, errors);
    readFiniteInRange(f.yM, `${prefix}[${i}].yM`, -100, 100, errors);
  }
}

function validateComponent(
  raw: unknown,
  idx: number,
  seenIds: Set<string>,
  registry: ReturnType<typeof createDefaultBenchRegistry>,
  errors: string[],
): CircuitComponent | null {
  if (!isPlainObject(raw)) {
    errors.push(`components[${idx}] must be an object`);
    return null;
  }
  const id = readReqString(raw, 'id', 48, errors);
  if (id) {
    if (FORBIDDEN_KEYS.has(id) || RESERVED_COMPONENT_IDS.has(id)) {
      errors.push(`Component id "${id}" is reserved and cannot be used at components[${idx}]`);
    }
    if (seenIds.has(id)) {
      errors.push(`Duplicate component id "${id}" at components[${idx}]`);
    }
    seenIds.add(id);
  }
  const kindRaw = Object.hasOwn(raw, 'kind') ? raw.kind : undefined;
  if (typeof kindRaw !== 'string' || !VALID_COMPONENT_KINDS.has(kindRaw as CircuitComponent['kind'])) {
    errors.push(`components[${idx}].kind "${String(kindRaw)}" is not a supported component kind`);
    return null;
  }
  const kind = kindRaw as CircuitComponent['kind'];
  const expectedPins = kind === 'bjt_npn' || kind === 'mosfet_n' ? 3 : 2;
  const rawPins = Object.hasOwn(raw, 'pins') ? raw.pins : undefined;
  if (!Array.isArray(rawPins) || rawPins.length !== expectedPins) {
    errors.push(`components[${idx}] (${kind}) must have exactly ${expectedPins} pin terminals`);
    return null;
  }
  const pins: string[] = [];
  for (let p = 0; p < rawPins.length; p += 1) {
    const pin = rawPins[p];
    const trimmedPin = typeof pin === 'string' ? pin.trim() : '';
    if (!trimmedPin || !isValidBenchTerminal(trimmedPin, registry)) {
      errors.push(`components[${idx}].pins[${p}] "${String(pin)}" is not a valid breadboard or bench terminal`);
    } else {
      pins.push(trimmedPin);
    }
  }

  switch (kind) {
    case 'resistor':
      readFiniteInRange(raw.resistanceOhms, `components[${idx}].resistanceOhms`, 0, 1e9, errors, true);
      break;
    case 'capacitor':
      readFiniteInRange(raw.capacitanceF, `components[${idx}].capacitanceF`, 0, 100, errors, true);
      readOptFiniteInRange(raw, 'initialVoltageV', `components[${idx}].initialVoltageV`, -1000, 1000, errors);
      break;
    case 'inductor':
      readFiniteInRange(raw.inductanceH, `components[${idx}].inductanceH`, 0, 1000, errors, true);
      readOptFiniteInRange(raw, 'initialCurrentA', `components[${idx}].initialCurrentA`, -100, 100, errors);
      break;
    case 'dc_voltage_source':
      readFiniteInRange(raw.voltageV, `components[${idx}].voltageV`, -1000, 1000, errors);
      readOptFiniteInRange(raw, 'internalResistanceOhms', `components[${idx}].internalResistanceOhms`, 0, 1e6, errors);
      readOptFiniteInRange(raw, 'currentLimitA', `components[${idx}].currentLimitA`, 0, 100, errors, true);
      readOptFiniteInRange(raw, 'fuseLimitA', `components[${idx}].fuseLimitA`, 0, 500, errors, true);
      break;
    case 'dc_current_source':
      readFiniteInRange(raw.currentA, `components[${idx}].currentA`, -100, 100, errors);
      break;
    case 'diode':
      readOptFiniteInRange(raw, 'idealityN', `components[${idx}].idealityN`, 0.1, 10, errors);
      readOptFiniteInRange(raw, 'saturationCurrentA', `components[${idx}].saturationCurrentA`, 0, 1, errors, true);
      readOptFiniteInRange(raw, 'seriesResistanceOhms', `components[${idx}].seriesResistanceOhms`, 0, 1e6, errors);
      break;
    case 'zener':
      readFiniteInRange(raw.zenerVoltageV, `components[${idx}].zenerVoltageV`, 0, 200, errors, true);
      readOptFiniteInRange(raw, 'zenerResistanceOhms', `components[${idx}].zenerResistanceOhms`, 0, 1e6, errors);
      readOptFiniteInRange(raw, 'idealityN', `components[${idx}].idealityN`, 0.1, 10, errors);
      readOptFiniteInRange(raw, 'saturationCurrentA', `components[${idx}].saturationCurrentA`, 0, 1, errors, true);
      readOptFiniteInRange(raw, 'kneeCurrentA', `components[${idx}].kneeCurrentA`, 0, 1, errors, true);
      break;
    case 'photodiode':
      if (
        raw.wavelengthNm !== 'dark' &&
        (typeof raw.wavelengthNm !== 'number' || !Number.isFinite(raw.wavelengthNm) || raw.wavelengthNm <= 0)
      ) {
        errors.push(`components[${idx}].wavelengthNm must be 'dark' or a positive number`);
      }
      readFiniteInRange(raw.irradianceMwCm2, `components[${idx}].irradianceMwCm2`, 0, 10000, errors);
      readOptFiniteInRange(raw, 'activeAreaCm2', `components[${idx}].activeAreaCm2`, 0, 100, errors, true);
      readOptFiniteInRange(raw, 'idealityN', `components[${idx}].idealityN`, 0.1, 10, errors);
      readOptFiniteInRange(raw, 'saturationCurrentA', `components[${idx}].saturationCurrentA`, 0, 1, errors, true);
      readOptFiniteInRange(raw, 'shuntResistanceOhms', `components[${idx}].shuntResistanceOhms`, 0, 1e12, errors, true);
      readOptFiniteInRange(raw, 'seriesResistanceOhms', `components[${idx}].seriesResistanceOhms`, 0, 1e6, errors);
      break;
    case 'bjt_npn':
      readOptFiniteInRange(raw, 'betaF', `components[${idx}].betaF`, 1, 2000, errors);
      readOptFiniteInRange(raw, 'betaR', `components[${idx}].betaR`, 0, 100, errors, true);
      readOptFiniteInRange(raw, 'saturationCurrentA', `components[${idx}].saturationCurrentA`, 0, 1, errors, true);
      readOptFiniteInRange(raw, 'earlyVoltageV', `components[${idx}].earlyVoltageV`, 0, 10000, errors, true);
      break;
    case 'mosfet_n':
      readOptFiniteInRange(raw, 'thresholdV', `components[${idx}].thresholdV`, -20, 20, errors);
      readOptFiniteInRange(raw, 'kN', `components[${idx}].kN`, 0, 100, errors, true);
      readOptFiniteInRange(raw, 'lambda', `components[${idx}].lambda`, 0, 5, errors);
      break;
    case 'dmm':
      if (typeof raw.mode !== 'string' || !VALID_DMM_MODES.has(raw.mode as DmmMode)) {
        errors.push(`components[${idx}].mode "${String(raw.mode)}" is not a valid DMM mode`);
      }
      break;
    case 'switch':
      if (typeof raw.closed !== 'boolean') {
        errors.push(`components[${idx}].closed must be a boolean`);
      }
      break;
  }

  const clone = JSON.parse(JSON.stringify(raw)) as CircuitComponent;
  clone.id = id || clone.id;
  if (pins.length === expectedPins) {
    (clone as { pins: string[] }).pins = pins;
  }
  return clone;
}

function validateDomainBlock(
  benchType: BenchType,
  obj: Record<string, unknown>,
  errors: string[],
  warnings: string[],
): void {
  const requireBlock = (key: string): Record<string, unknown> | null => {
    const val = Object.hasOwn(obj, key) ? obj[key] : undefined;
    if (!isPlainObject(val)) {
      errors.push(`benchType "${benchType}" requires a valid "${key}" configuration object`);
      return null;
    }
    return val;
  };

  if (Object.hasOwn(obj, 'initialOptics') && obj.initialOptics !== undefined) {
    if (!isPlainObject(obj.initialOptics)) {
      errors.push('"initialOptics" must be an object');
    } else {
      const opt = obj.initialOptics;
      readBool(opt, 'lampOn', 'initialOptics.lampOn', errors);
      readBool(opt, 'lensInstalled', 'initialOptics.lensInstalled', errors);
      if (typeof opt.filterId !== 'string' || !VALID_OPTICS_FILTERS.has(opt.filterId)) {
        errors.push('initialOptics.filterId must be one of 405, 470, 525, 590, 635, 850, dark');
      }
      readFiniteInRange(opt.irradianceMwCm2, 'initialOptics.irradianceMwCm2', 0, 10000, errors);
      readFiniteInRange(opt.distanceCm, 'initialOptics.distanceCm', 1, 500, errors);
    }
  }

  if (Object.hasOwn(obj, 'initialFgen') && obj.initialFgen !== undefined) {
    if (!isPlainObject(obj.initialFgen)) {
      errors.push('"initialFgen" must be an object');
    } else {
      readBool(obj.initialFgen, 'enabled', 'initialFgen.enabled', errors);
      readFiniteInRange(obj.initialFgen.amplitudeMv, 'initialFgen.amplitudeMv', 0, 50000, errors);
      readFiniteInRange(obj.initialFgen.frequencyHz, 'initialFgen.frequencyHz', 0, 1e7, errors, true);
    }
  }

  switch (benchType) {
    case 'ac_rlc': {
      const cfg = requireBlock('initialAcRlc');
      if (cfg) {
        readFiniteInRange(cfg.rmsV, 'initialAcRlc.rmsV', 0, 500, errors);
        readFiniteInRange(cfg.frequencyHz, 'initialAcRlc.frequencyHz', 0, 1e6, errors, true);
        readFiniteInRange(cfg.rOhms, 'initialAcRlc.rOhms', 0, 1e7, errors, true);
        readFiniteInRange(cfg.lHenries, 'initialAcRlc.lHenries', 0, 100, errors, true);
        readFiniteInRange(cfg.cFarads, 'initialAcRlc.cFarads', 0, 10, errors, true);
      }
      break;
    }
    case 'three_phase': {
      const cfg = requireBlock('initialThreePhase');
      if (cfg) {
        readEnum(cfg, 'connection', 'initialThreePhase.connection', ['STAR', 'DELTA'] as const, errors);
        readFiniteInRange(cfg.lineVoltageRmsV, 'initialThreePhase.lineVoltageRmsV', 0, 1000, errors);
        readFiniteInRange(cfg.frequencyHz, 'initialThreePhase.frequencyHz', 1, 1000, errors);
        readBool(cfg, 'neutralConnected', 'initialThreePhase.neutralConnected', errors);
        readFiniteInRange(cfg.rOhms, 'initialThreePhase.rOhms', 0, 1e6, errors, true);
        readFiniteInRange(cfg.lHenries, 'initialThreePhase.lHenries', 0, 100, errors);
        readFiniteInRange(cfg.unbalanceFactorR, 'initialThreePhase.unbalanceFactorR', 0.01, 20, errors);
        if (!isPlainObject(cfg.openLines)) {
          errors.push('initialThreePhase.openLines must be an object with boolean R, Y, B, N flags');
        } else {
          for (const ph of ['R', 'Y', 'B', 'N']) {
            readBool(cfg.openLines, ph, `initialThreePhase.openLines.${ph}`, errors);
          }
        }
      }
      break;
    }
    case 'transformer': {
      const cfg = requireBlock('initialTransformer');
      if (cfg) {
        readEnum(cfg, 'mode', 'initialTransformer.mode', ['OC', 'SC', 'LOAD'] as const, errors);
        readFiniteInRange(cfg.variacVoltageV, 'initialTransformer.variacVoltageV', 0, 500, errors);
        readFiniteInRange(cfg.frequencyHz, 'initialTransformer.frequencyHz', 1, 1000, errors);
        readFiniteInRange(cfg.loadResistanceOhms, 'initialTransformer.loadResistanceOhms', 0, 1e6, errors, true);
        readFiniteInRange(cfg.loadInductanceH, 'initialTransformer.loadInductanceH', 0, 100, errors);
      }
      break;
    }
    case 'dc_machine': {
      const cfg = requireBlock('initialDcMachine');
      if (cfg) {
        readEnum(cfg, 'mode', 'initialDcMachine.mode', ['MOTOR', 'GENERATOR'] as const, errors);
        readFiniteInRange(cfg.supplyVoltageV, 'initialDcMachine.supplyVoltageV', 0, 500, errors);
        readFiniteInRange(cfg.armatureRheostatOhms, 'initialDcMachine.armatureRheostatOhms', 0, 5000, errors);
        readFiniteInRange(cfg.fieldRheostatOhms, 'initialDcMachine.fieldRheostatOhms', 0, 5000, errors);
        readFiniteInRange(cfg.loadTorqueNm, 'initialDcMachine.loadTorqueNm', 0, 1000, errors);
        readFiniteInRange(cfg.primeMoverRpm, 'initialDcMachine.primeMoverRpm', 0, 10000, errors);
        readFiniteInRange(cfg.generatorLoadOhms, 'initialDcMachine.generatorLoadOhms', 0, 1e6, errors, true);
        readBool(cfg, 'fieldOpenFault', 'initialDcMachine.fieldOpenFault', errors);
        readBool(cfg, 'explodedCutout', 'initialDcMachine.explodedCutout', errors);
      }
      break;
    }
    case 'optics_microscope': {
      const cfg = requireBlock('initialMicroscope');
      if (cfg) {
        readEnum(cfg, 'mode', 'initialMicroscope.mode', ['wedge', 'newton'] as const, errors);
        readFiniteInRange(cfg.wavelengthNm, 'initialMicroscope.wavelengthNm', 100, 2000, errors);
        readEnum(cfg, 'medium', 'initialMicroscope.medium', ['air', 'water', 'oil'] as const, errors);
        readFiniteInRange(cfg.wireThicknessUm, 'initialMicroscope.wireThicknessUm', 1, 5000, errors);
        readFiniteInRange(cfg.plateLengthMm, 'initialMicroscope.plateLengthMm', 5, 500, errors);
        readFiniteInRange(cfg.lensRadiusMm, 'initialMicroscope.lensRadiusMm', 10, 10000, errors);
        readFiniteInRange(cfg.carriageMm, 'initialMicroscope.carriageMm', 0, 200, errors);
      }
      break;
    }
    case 'optics_laser': {
      const cfg = requireBlock('initialLaser');
      if (cfg) {
        readEnum(cfg, 'mode', 'initialLaser.mode', ['diffraction', 'fibre'] as const, errors);
        readFiniteInRange(cfg.wavelengthNm, 'initialLaser.wavelengthNm', 100, 2000, errors);
        readFiniteInRange(cfg.linesPerMm, 'initialLaser.linesPerMm', 1, 5000, errors);
        readFiniteInRange(cfg.screenDistanceCm, 'initialLaser.screenDistanceCm', 1, 1000, errors);
        readFiniteInRange(cfg.n1Core, 'initialLaser.n1Core', 1, 4, errors);
        readFiniteInRange(cfg.n2Cladding, 'initialLaser.n2Cladding', 1, 4, errors);
        readFiniteInRange(cfg.fibreScreenMm, 'initialLaser.fibreScreenMm', 1, 1000, errors);
      }
      break;
    }
    case 'optics_planck': {
      const cfg = requireBlock('initialPlanck');
      if (cfg) {
        readFiniteInRange(cfg.wavelengthNm, 'initialPlanck.wavelengthNm', 100, 2000, errors);
        readFiniteInRange(cfg.retardingVoltsV, 'initialPlanck.retardingVoltsV', 0, 50, errors);
        readFiniteInRange(cfg.intensityMwCm2, 'initialPlanck.intensityMwCm2', 0, 1000, errors);
        readBool(cfg, 'powerOn', 'initialPlanck.powerOn', errors);
        readEnum(cfg, 'displayMode', 'initialPlanck.displayMode', ['CURRENT', 'VOLTAGE'] as const, errors);
        if (![1, 0.1, 0.01, 0.001].includes(Number(cfg.currentMultiplier))) {
          errors.push('initialPlanck.currentMultiplier must be 1, 0.1, 0.01, or 0.001');
        }
        readFiniteInRange(cfg.lampIntensityPct, 'initialPlanck.lampIntensityPct', 0, 100, errors);
        readEnum(cfg, 'voltageDirection', 'initialPlanck.voltageDirection', ['reverse', 'forward'] as const, errors);
        readFiniteInRange(cfg.distanceCm, 'initialPlanck.distanceCm', 1, 200, errors);
        readBool(cfg, 'filterInstalled', 'initialPlanck.filterInstalled', errors);
      }
      break;
    }
    case 'sensor_pt100': {
      const cfg = requireBlock('initialPt100');
      if (cfg) {
        readFiniteInRange(cfg.bathTempC, 'initialPt100.bathTempC', -200, 850, errors);
        readFiniteInRange(cfg.bridgeBalanceOhms, 'initialPt100.bridgeBalanceOhms', 0, 10000, errors, true);
        readBool(cfg, 'twoWireFault', 'initialPt100.twoWireFault', errors);
        readBool(cfg, 'stirrerOn', 'initialPt100.stirrerOn', errors);
        readFiniteInRange(cfg.heaterPowerPct, 'initialPt100.heaterPowerPct', 0, 100, errors);
      }
      break;
    }
    case 'sensor_hall': {
      const cfg = requireBlock('initialHall');
      if (cfg) {
        readEnum(cfg, 'sampleId', 'initialHall.sampleId', ['ge_p', 'ge_n', 'inas_n'] as const, errors);
        readFiniteInRange(cfg.coilCurrentA, 'initialHall.coilCurrentA', -20, 20, errors);
        readFiniteInRange(cfg.sampleCurrentMa, 'initialHall.sampleCurrentMa', -200, 200, errors);
        readFiniteInRange(cfg.probeOffsetMm, 'initialHall.probeOffsetMm', -100, 100, errors);
      }
      break;
    }
    case 'sensor_ultrasonic': {
      const cfg = requireBlock('initialUltrasonic');
      if (cfg) {
        readFiniteInRange(cfg.reflectorCm, 'initialUltrasonic.reflectorCm', 0.5, 1000, errors);
        readFiniteInRange(cfg.ambientTempC, 'initialUltrasonic.ambientTempC', -50, 150, errors);
        readFiniteInRange(cfg.carrierKhz, 'initialUltrasonic.carrierKhz', 1, 5000, errors);
        readFiniteInRange(cfg.reflectorAngleDeg, 'initialUltrasonic.reflectorAngleDeg', -90, 90, errors);
      }
      break;
    }
    case 'em_sem':
    case 'em_tem': {
      const cfg = requireBlock('initialElectronScope');
      if (cfg) {
        readEnum(cfg, 'scope', 'initialElectronScope.scope', ['SEM', 'TEM'] as const, errors);
        readEnum(cfg, 'specimenId', 'initialElectronScope.specimenId', ['au_nanoparticles', 'al_cu_grain', 'si_microchip'] as const, errors);
        readFiniteInRange(cfg.beamKv, 'initialElectronScope.beamKv', 0.1, 1000, errors);
        readFiniteInRange(cfg.workingDistanceMm, 'initialElectronScope.workingDistanceMm', 0.5, 100, errors);
        readFiniteInRange(cfg.condenserPct, 'initialElectronScope.condenserPct', 0, 100, errors);
        readFiniteInRange(cfg.objectiveFocusPct, 'initialElectronScope.objectiveFocusPct', 0, 100, errors);
        readFiniteInRange(cfg.stigmatorX, 'initialElectronScope.stigmatorX', -100, 100, errors);
        readFiniteInRange(cfg.stigmatorY, 'initialElectronScope.stigmatorY', -100, 100, errors);
        readFiniteInRange(cfg.apertureUm, 'initialElectronScope.apertureUm', 1, 2000, errors);
        readFiniteInRange(cfg.magnification, 'initialElectronScope.magnification', 10, 1e7, errors);
        readFiniteInRange(cfg.stageXUm, 'initialElectronScope.stageXUm', -10000, 10000, errors);
        readFiniteInRange(cfg.stageYUm, 'initialElectronScope.stageYUm', -10000, 10000, errors);
        readEnum(cfg, 'detectorMode', 'initialElectronScope.detectorMode', ['SE', 'BSE'] as const, errors);
        readEnum(cfg, 'temMode', 'initialElectronScope.temMode', ['BRIGHT_FIELD', 'SAED'] as const, errors);
        readFiniteInRange(cfg.cameraLengthMm, 'initialElectronScope.cameraLengthMm', 10, 5000, errors);
      }
      break;
    }
    case 'mech_force_table':
    case 'mech_force_board':
    case 'mech_nonconcurrent': {
      const cfg = requireBlock('initialMechForceRig');
      if (cfg) {
        readEnum(cfg, 'variant', 'initialMechForceRig.variant', ['concurrent', 'polygon', 'nonconcurrent', 'lami'] as const, errors);
        readFiniteInRange(cfg.barLengthM, 'initialMechForceRig.barLengthM', 0, 50, errors, true);
        validateForceArray(cfg.forces, 'initialMechForceRig.forces', errors);
      }
      break;
    }
    case 'mech_bell_crank': {
      const cfg = requireBlock('initialMechBellCrank');
      if (cfg) {
        readFiniteInRange(cfg.leverAngleDeg, 'initialMechBellCrank.leverAngleDeg', -90, 90, errors);
        readFiniteInRange(cfg.springArmLengthM, 'initialMechBellCrank.springArmLengthM', 0, 10, errors, true);
        readFiniteInRange(cfg.springTensionN, 'initialMechBellCrank.springTensionN', 0, 10000, errors);
        if (!Array.isArray(cfg.loads)) {
          errors.push('initialMechBellCrank.loads must be an array');
        } else {
          for (let i = 0; i < cfg.loads.length; i += 1) {
            const ld = cfg.loads[i];
            if (!isPlainObject(ld)) {
              errors.push(`initialMechBellCrank.loads[${i}] must be an object`);
            } else {
              readReqString(ld, 'id', 48, errors);
              readFiniteInRange(ld.weightN, `initialMechBellCrank.loads[${i}].weightN`, 0, 10000, errors);
              readFiniteInRange(ld.distanceM, `initialMechBellCrank.loads[${i}].distanceM`, 0, 10, errors);
            }
          }
        }
      }
      break;
    }
    case 'mech_jib_crane': {
      const cfg = requireBlock('initialMechJibCrane');
      if (cfg) {
        readFiniteInRange(cfg.loadN, 'initialMechJibCrane.loadN', 0, 100000, errors);
        readFiniteInRange(cfg.postHeightM, 'initialMechJibCrane.postHeightM', 0, 50, errors, true);
        readFiniteInRange(cfg.jibLengthM, 'initialMechJibCrane.jibLengthM', 0, 50, errors, true);
        readFiniteInRange(cfg.tieLengthM, 'initialMechJibCrane.tieLengthM', 0, 50, errors, true);
      }
      break;
    }
    case 'mech_beam': {
      const cfg = requireBlock('initialMechBeam');
      if (cfg) {
        readFiniteInRange(cfg.lengthM, 'initialMechBeam.lengthM', 0, 100, errors, true);
        readEnum(cfg, 'supportStyle', 'initialMechBeam.supportStyle', ['simply_supported', 'cantilever'] as const, errors);
        readFiniteInRange(cfg.supportAXM, 'initialMechBeam.supportAXM', 0, 100, errors);
        readFiniteInRange(cfg.supportBXM, 'initialMechBeam.supportBXM', 0, 100, errors);
        if (!Array.isArray(cfg.pointLoads)) {
          errors.push('initialMechBeam.pointLoads must be an array');
        } else {
          for (let i = 0; i < cfg.pointLoads.length; i += 1) {
            const p = cfg.pointLoads[i];
            if (!isPlainObject(p)) {
              errors.push(`initialMechBeam.pointLoads[${i}] must be an object`);
            } else {
              readReqString(p, 'id', 48, errors);
              readFiniteInRange(p.magnitudeN, `initialMechBeam.pointLoads[${i}].magnitudeN`, 0, 1e6, errors);
              readFiniteInRange(p.xM, `initialMechBeam.pointLoads[${i}].xM`, 0, 100, errors);
              readFiniteInRange(p.angleDeg, `initialMechBeam.pointLoads[${i}].angleDeg`, -360, 360, errors);
            }
          }
        }
        readBool(cfg, 'udlEnabled', 'initialMechBeam.udlEnabled', errors);
        readFiniteInRange(cfg.udlStartM, 'initialMechBeam.udlStartM', 0, 100, errors);
        readFiniteInRange(cfg.udlEndM, 'initialMechBeam.udlEndM', 0, 100, errors);
        readFiniteInRange(cfg.udlStartNpm, 'initialMechBeam.udlStartNpm', -1e5, 1e5, errors);
        readFiniteInRange(cfg.udlEndNpm, 'initialMechBeam.udlEndNpm', -1e5, 1e5, errors);
        readFiniteInRange(cfg.appliedMomentNm, 'initialMechBeam.appliedMomentNm', -1e6, 1e6, errors);
        readFiniteInRange(cfg.appliedMomentXM, 'initialMechBeam.appliedMomentXM', 0, 100, errors);
      }
      break;
    }
    case 'mech_friction': {
      const cfg = requireBlock('initialMechFriction');
      if (cfg) {
        readEnum(cfg, 'surfaceId', 'initialMechFriction.surfaceId', ['wood_wood', 'steel_wood', 'brass_steel', 'glass_glass', 'custom'] as const, errors);
        const muS = readFiniteInRange(cfg.muStatic, 'initialMechFriction.muStatic', 0, 5, errors);
        const muK = readFiniteInRange(cfg.muKinetic, 'initialMechFriction.muKinetic', 0, 5, errors);
        readFiniteInRange(cfg.inclineDeg, 'initialMechFriction.inclineDeg', 0, 89.9, errors);
        readFiniteInRange(cfg.blockMassKg, 'initialMechFriction.blockMassKg', 0, 5000, errors, true);
        readFiniteInRange(cfg.panMassKg, 'initialMechFriction.panMassKg', 0, 5000, errors);
        if (muK > muS) {
          warnings.push('initialMechFriction.muKinetic exceeds muStatic; static breakaway threshold will still dominate.');
        }
      }
      break;
    }
    case 'mech_restitution': {
      const cfg = requireBlock('initialMechRestitution');
      if (cfg) {
        readEnum(cfg, 'mode', 'initialMechRestitution.mode', ['drop', 'collision'] as const, errors);
        readEnum(cfg, 'materialId', 'initialMechRestitution.materialId', ['steel_steel', 'glass_marble', 'rubber_steel', 'brass_wood', 'putty', 'custom'] as const, errors);
        readFiniteInRange(cfg.restitutionE, 'initialMechRestitution.restitutionE', 0, 1, errors);
        readFiniteInRange(cfg.dropHeightM, 'initialMechRestitution.dropHeightM', 0, 100, errors, true);
        readFiniteInRange(cfg.m1Kg, 'initialMechRestitution.m1Kg', 0, 1000, errors, true);
        readFiniteInRange(cfg.u1Mps, 'initialMechRestitution.u1Mps', -200, 200, errors);
        readFiniteInRange(cfg.m2Kg, 'initialMechRestitution.m2Kg', 0, 1000, errors, true);
        readFiniteInRange(cfg.u2Mps, 'initialMechRestitution.u2Mps', -200, 200, errors);
        readFiniteInRange(cfg.dropSeq, 'initialMechRestitution.dropSeq', 0, 1e9, errors);
      }
      break;
    }
    case 'mech_robot_dh': {
      const cfg = requireBlock('initialMechRobot');
      if (cfg) {
        readEnum(
          cfg,
          'presetId',
          'initialMechRobot.presetId',
          ['planar_2r', 'planar_3r', 'articulated_3r', 'scara_rrpr', 'stanford_6dof', 'puma_6r'] as const,
          errors,
        );
        if (!Array.isArray(cfg.rows) || cfg.rows.length === 0) {
          errors.push(`initialMechRobot.rows must be a non-empty D-H row array`);
        } else {
          for (let i = 0; i < cfg.rows.length; i += 1) {
            const row = cfg.rows[i];
            if (!isPlainObject(row)) {
              errors.push(`initialMechRobot.rows[${i}] must be an object`);
            } else {
              if (row.jointType !== 'R' && row.jointType !== 'P') {
                errors.push(`initialMechRobot.rows[${i}].jointType must be "R" or "P"`);
              }
              readFiniteInRange(row.thetaDeg, `initialMechRobot.rows[${i}].thetaDeg`, -720, 720, errors);
              readFiniteInRange(row.dM, `initialMechRobot.rows[${i}].dM`, -10, 10, errors);
              readFiniteInRange(row.aM, `initialMechRobot.rows[${i}].aM`, -10, 10, errors);
              readFiniteInRange(row.alphaDeg, `initialMechRobot.rows[${i}].alphaDeg`, -360, 360, errors);
            }
          }
        }
        readBool(cfg, 'showFrames', 'initialMechRobot.showFrames', errors);
        readBool(cfg, 'showTrace', 'initialMechRobot.showTrace', errors);
        if (!isPlainObject(cfg.ikTarget)) {
          errors.push('initialMechRobot.ikTarget must be an object');
        } else {
          readFiniteInRange(cfg.ikTarget.x, 'initialMechRobot.ikTarget.x', -10, 10, errors);
          readFiniteInRange(cfg.ikTarget.y, 'initialMechRobot.ikTarget.y', -10, 10, errors);
          readFiniteInRange(cfg.ikTarget.z, 'initialMechRobot.ikTarget.z', -10, 10, errors);
          readFiniteInRange(cfg.ikTarget.rollDeg, 'initialMechRobot.ikTarget.rollDeg', -360, 360, errors);
          readFiniteInRange(cfg.ikTarget.pitchDeg, 'initialMechRobot.ikTarget.pitchDeg', -360, 360, errors);
          readFiniteInRange(cfg.ikTarget.yawDeg, 'initialMechRobot.ikTarget.yawDeg', -360, 360, errors);
          readBool(cfg.ikTarget, 'useOrientation', 'initialMechRobot.ikTarget.useOrientation', errors);
        }
        readFiniteInRange(cfg.animSeq, 'initialMechRobot.animSeq', 0, 1e9, errors);
      }
      break;
    }
    case 'mech_code_vector': {
      const cfg = requireBlock('initialMechCodeVector');
      if (cfg) {
        validateForceArray(cfg.forces, 'initialMechCodeVector.forces', errors);
        readReqString(cfg, 'fxExpr', 240, errors);
        readReqString(cfg, 'fyExpr', 240, errors);
        readReqString(cfg, 'resultantExpr', 240, errors);
        readReqString(cfg, 'angleExpr', 240, errors);
      }
      break;
    }
    case 'mech_code_beam': {
      const cfg = requireBlock('initialMechCodeBeam');
      if (cfg) {
        readFiniteInRange(cfg.lengthM, 'initialMechCodeBeam.lengthM', 0, 100, errors, true);
        readFiniteInRange(cfg.supportAXM, 'initialMechCodeBeam.supportAXM', 0, 100, errors);
        readFiniteInRange(cfg.supportBXM, 'initialMechCodeBeam.supportBXM', 0, 100, errors);
        readFiniteInRange(cfg.w1N, 'initialMechCodeBeam.w1N', 0, 1e6, errors);
        readFiniteInRange(cfg.x1M, 'initialMechCodeBeam.x1M', 0, 100, errors);
        readFiniteInRange(cfg.w2N, 'initialMechCodeBeam.w2N', 0, 1e6, errors);
        readFiniteInRange(cfg.x2M, 'initialMechCodeBeam.x2M', 0, 100, errors);
        readFiniteInRange(cfg.udlNpm, 'initialMechCodeBeam.udlNpm', -1e5, 1e5, errors);
        readReqString(cfg, 'raExpr', 240, errors);
        readReqString(cfg, 'rbExpr', 240, errors);
      }
      break;
    }
    case 'breadboard':
    case 'optics':
      break;
  }
}

/**
 * Validates an untrusted community JSON object or JSON string against the Techne
 * declarative experiment schema (`schemaVersion: "1.0"`).
 */
export function validateCommunityPreset(rawInput: unknown): CommunityValidationResult {
  let raw = rawInput;
  if (typeof rawInput === 'string') {
    try {
      raw = JSON.parse(rawInput);
    } catch (err) {
      return {
        ok: false,
        errors: [`Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`],
      };
    }
  }

  if (!isPlainObject(raw)) {
    return { ok: false, errors: ['Community experiment document must be a JSON object'] };
  }

  const forbidden = findForbiddenKeyIterative(raw);
  if (forbidden) {
    return { ok: false, errors: [`Forbidden prototype key or nesting error at ${forbidden}`] };
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  const schemaVersion = Object.hasOwn(raw, 'schemaVersion') ? raw.schemaVersion : undefined;
  if (schemaVersion !== COMMUNITY_SCHEMA_VERSION) {
    errors.push(`"schemaVersion" must equal "${COMMUNITY_SCHEMA_VERSION}"`);
  }

  const id = readReqString(raw, 'id', 48, errors);
  if (id) {
    if (FORBIDDEN_KEYS.has(id)) {
      errors.push(`"id" ("${id}") is a reserved JavaScript property name`);
    } else if (!SAFE_ID_RE.test(id)) {
      errors.push(`"id" ("${id}") must start with alphanumeric and contain only letters, digits, _, ., *, -`);
    }
  }
  const shortCode = readReqString(raw, 'shortCode', 24, errors);
  const title = readReqString(raw, 'title', 160, errors);
  const formulaNote = readReqString(raw, 'formulaNote', 600, errors);

  const subjectRaw = Object.hasOwn(raw, 'subject') ? raw.subject : undefined;
  if (typeof subjectRaw !== 'string' || !VALID_SUBJECTS.has(subjectRaw as PracticalBenchPreset['subject'])) {
    errors.push(`"subject" must be one of: AP, BEEE, AMRD, SANDBOX`);
  }

  const benchTypeRaw = Object.hasOwn(raw, 'benchType') ? raw.benchType : undefined;
  let benchType: BenchType = 'breadboard';
  if (typeof benchTypeRaw !== 'string' || !VALID_BENCH_TYPES.has(benchTypeRaw as BenchType)) {
    errors.push(`"benchType" "${String(benchTypeRaw)}" is not a supported bench type`);
  } else {
    benchType = benchTypeRaw as BenchType;
  }

  let defaultCamera: PracticalBenchPreset['defaultCamera'] = 'overview';
  if (Object.hasOwn(raw, 'defaultCamera') && raw.defaultCamera !== undefined) {
    if (
      typeof raw.defaultCamera !== 'string' ||
      !VALID_CAMERAS.has(raw.defaultCamera as PracticalBenchPreset['defaultCamera'])
    ) {
      errors.push(`"defaultCamera" must be one of overview, breadboard, psu, optics, dmm, ac_bench`);
    } else {
      defaultCamera = raw.defaultCamera as PracticalBenchPreset['defaultCamera'];
    }
  }

  const manualTitle = readOptString(raw, 'manualTitle', title || id || 'Community Practical', 200, errors);
  const videoUrlInput = readOptString(raw, 'videoUrl', 'https://www.youtube.com/', 300, errors);
  const videoUrl = validateSafeHttpUrl(videoUrlInput, errors);
  const videoTitle = readOptString(raw, 'videoTitle', title || 'Community Reference Video', 160, errors);

  const initialCh1V =
    Object.hasOwn(raw, 'initialCh1V') && raw.initialCh1V !== undefined
      ? readFiniteInRange(raw.initialCh1V, 'initialCh1V', 0, 250, errors)
      : 5;
  const initialCh2V =
    Object.hasOwn(raw, 'initialCh2V') && raw.initialCh2V !== undefined
      ? readFiniteInRange(raw.initialCh2V, 'initialCh2V', 0, 250, errors)
      : 0;
  const initialCh1PowerOn =
    Object.hasOwn(raw, 'initialCh1PowerOn') && raw.initialCh1PowerOn !== undefined
      ? (typeof raw.initialCh1PowerOn === 'boolean'
          ? raw.initialCh1PowerOn
          : (errors.push('"initialCh1PowerOn" must be a boolean'), true))
      : true;
  const ch2PowerOn =
    Object.hasOwn(raw, 'ch2PowerOn') && raw.ch2PowerOn !== undefined
      ? (typeof raw.ch2PowerOn === 'boolean' ? raw.ch2PowerOn : (errors.push('"ch2PowerOn" must be a boolean'), false))
      : false;

  let initialDmmMode: DmmMode = 'DC_VOLTS';
  if (Object.hasOwn(raw, 'initialDmmMode') && raw.initialDmmMode !== undefined) {
    if (typeof raw.initialDmmMode !== 'string' || !VALID_DMM_MODES.has(raw.initialDmmMode as DmmMode)) {
      errors.push(`"initialDmmMode" "${String(raw.initialDmmMode)}" is not valid`);
    } else {
      initialDmmMode = raw.initialDmmMode as DmmMode;
    }
  }

  const registry = createDefaultBenchRegistry();
  const seenComponentIds = new Set<string>();
  const components: CircuitComponent[] = [];
  if (!Object.hasOwn(raw, 'components') || !Array.isArray(raw.components)) {
    errors.push('"components" must be an array (empty [] allowed for non-breadboard rigs)');
  } else {
    for (let i = 0; i < raw.components.length; i += 1) {
      const comp = validateComponent(raw.components[i], i, seenComponentIds, registry, errors);
      if (comp) components.push(comp);
    }
    if (benchType === 'breadboard' && components.length === 0) {
      warnings.push('Breadboard experiment has zero components; student will start with an empty board.');
    }
  }

  const assistedWires: JumperWire[] = [];
  if (Object.hasOwn(raw, 'assistedWires') && raw.assistedWires !== undefined) {
    if (!Array.isArray(raw.assistedWires)) {
      errors.push('"assistedWires" must be an array');
    } else {
      const wireIds = new Set<string>();
      for (let i = 0; i < raw.assistedWires.length; i += 1) {
        const w = raw.assistedWires[i];
        if (!isPlainObject(w)) {
          errors.push(`assistedWires[${i}] must be an object`);
          continue;
        }
        const wid = readReqString(w, 'id', 48, errors);
        if (wid) {
          if (wireIds.has(wid)) errors.push(`Duplicate assistedWires id "${wid}"`);
          wireIds.add(wid);
        }
        const from = readReqString(w, 'from', 48, errors);
        const to = readReqString(w, 'to', 48, errors);
        if (from && !isValidBenchTerminal(from, registry)) {
          errors.push(`assistedWires[${i}].from "${from}" is not a valid terminal`);
        }
        if (to && !isValidBenchTerminal(to, registry)) {
          errors.push(`assistedWires[${i}].to "${to}" is not a valid terminal`);
        }
        if (from && to && from.trim().toUpperCase() === to.trim().toUpperCase()) {
          errors.push(`assistedWires[${i}] endpoints cannot be identical ("${from}")`);
        }
        assistedWires.push({
          id: wid || `w-${i + 1}`,
          from,
          to,
          ...(typeof w.color === 'string' && w.color.trim() ? { color: w.color.trim() } : {}),
        });
      }
    }
  }

  let plotSpec: PracticalBenchPreset['plotSpec'] = {
    title: 'Lab Characteristic',
    xLabel: 'Input',
    yLabel: 'Output',
    xKey: 'psuCh1V',
    yKey: 'dmmValue',
  };
  if (!Object.hasOwn(raw, 'plotSpec') || !isPlainObject(raw.plotSpec)) {
    errors.push('"plotSpec" must be an object with title, xLabel, yLabel, xKey, yKey');
  } else {
    const pTitle = readReqString(raw.plotSpec, 'title', 120, errors);
    const xLabel = readReqString(raw.plotSpec, 'xLabel', 80, errors);
    const yLabel = readReqString(raw.plotSpec, 'yLabel', 80, errors);
    const xKey = Object.hasOwn(raw.plotSpec, 'xKey') ? raw.plotSpec.xKey : undefined;
    const yKey = Object.hasOwn(raw.plotSpec, 'yKey') ? raw.plotSpec.yKey : undefined;
    if (
      typeof xKey !== 'string' ||
      !VALID_PLOT_X_KEYS.has(xKey as PracticalBenchPreset['plotSpec']['xKey'])
    ) {
      errors.push('"plotSpec.xKey" must be psuCh1V, loadOhms, wavelengthNm, irradiance, or frequencyHz');
    }
    if (
      typeof yKey !== 'string' ||
      !VALID_PLOT_Y_KEYS.has(yKey as PracticalBenchPreset['plotSpec']['yKey'])
    ) {
      errors.push('"plotSpec.yKey" must be dmmValue or loadPowerMw');
    }
    if (pTitle && xLabel && yLabel && typeof xKey === 'string' && typeof yKey === 'string') {
      plotSpec = {
        title: pTitle,
        xLabel,
        yLabel,
        xKey: xKey as PracticalBenchPreset['plotSpec']['xKey'],
        yKey: yKey as PracticalBenchPreset['plotSpec']['yKey'],
      };
    }
  }

  const schematicHints: PracticalBenchPreset['schematicHints'] = [];
  if (Object.hasOwn(raw, 'schematicHints') && raw.schematicHints !== undefined) {
    if (!Array.isArray(raw.schematicHints)) {
      errors.push('"schematicHints" must be an array');
    } else {
      for (let i = 0; i < raw.schematicHints.length; i += 1) {
        const h = raw.schematicHints[i];
        if (!isPlainObject(h)) {
          errors.push(`schematicHints[${i}] must be an object`);
          continue;
        }
        const hid = readReqString(h, 'id', 48, errors);
        const hx = readFiniteInRange(h.x, `schematicHints[${i}].x`, -2000, 4000, errors);
        const hy = readFiniteInRange(h.y, `schematicHints[${i}].y`, -2000, 4000, errors);
        schematicHints.push({
          id: hid,
          x: hx,
          y: hy,
          ...(h.orientation === 'H' || h.orientation === 'V' ? { orientation: h.orientation } : {}),
          ...(typeof h.label === 'string' ? { label: h.label } : {}),
        });
      }
    }
  }

  const guidedSteps: PracticalBenchPreset['guidedSteps'] = [];
  if (Object.hasOwn(raw, 'guidedSteps') && raw.guidedSteps !== undefined) {
    if (!Array.isArray(raw.guidedSteps)) {
      errors.push('"guidedSteps" must be an array');
    } else {
      for (let i = 0; i < raw.guidedSteps.length; i += 1) {
        const step = raw.guidedSteps[i];
        if (!isPlainObject(step)) {
          errors.push(`guidedSteps[${i}] must be an object`);
          continue;
        }
        const sid = readReqString(step, 'id', 48, errors);
        const sTitle = readReqString(step, 'title', 120, errors);
        const sDetail = readReqString(step, 'detail', 600, errors);
        let reqWires: Array<[TerminalRef, TerminalRef]> | undefined;
        if (Object.hasOwn(step, 'requiredWires') && step.requiredWires !== undefined) {
          if (!Array.isArray(step.requiredWires)) {
            errors.push(`guidedSteps[${i}].requiredWires must be an array of [from, to] pairs`);
          } else {
            reqWires = [];
            for (let j = 0; j < step.requiredWires.length; j += 1) {
              const pair = step.requiredWires[j];
              if (
                !Array.isArray(pair) ||
                pair.length !== 2 ||
                typeof pair[0] !== 'string' ||
                typeof pair[1] !== 'string' ||
                !isValidBenchTerminal(pair[0].trim(), registry) ||
                !isValidBenchTerminal(pair[1].trim(), registry)
              ) {
                errors.push(`guidedSteps[${i}].requiredWires[${j}] must contain two valid terminal references`);
              } else {
                reqWires.push([pair[0].trim(), pair[1].trim()]);
              }
            }
          }
        }
        guidedSteps.push({
          id: sid,
          title: sTitle,
          detail: sDetail,
          ...(reqWires ? { requiredWires: reqWires } : {}),
        });
      }
    }
  }

  if (Object.hasOwn(raw, 'variableLoadId') && raw.variableLoadId !== undefined) {
    if (typeof raw.variableLoadId !== 'string' || !seenComponentIds.has(raw.variableLoadId)) {
      errors.push(`"variableLoadId" ("${String(raw.variableLoadId)}") must match a component id in components[]`);
    }
  }

  if (Object.hasOwn(raw, 'colorCodeTargetId') && raw.colorCodeTargetId !== undefined) {
    if (typeof raw.colorCodeTargetId !== 'string' || !seenComponentIds.has(raw.colorCodeTargetId)) {
      errors.push(`"colorCodeTargetId" ("${String(raw.colorCodeTargetId)}") must match a component id in components[]`);
    }
  }

  validateDomainBlock(benchType, raw, errors, warnings);

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const cloneObj = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  const domainExtras: Record<string, unknown> = {};
  for (const key of DOMAIN_CONFIG_KEYS) {
    if (Object.hasOwn(cloneObj, key) && isPlainObject(cloneObj[key])) {
      domainExtras[key] = cloneObj[key];
    }
  }
  const preset: PracticalBenchPreset = {
    id: id as PracticalBenchId,
    shortCode,
    title,
    subject: subjectRaw as PracticalBenchPreset['subject'],
    benchType,
    defaultCamera,
    formulaNote,
    initialCh1V,
    initialCh1PowerOn,
    initialCh2V,
    ch2PowerOn,
    initialDmmMode,
    ...(typeof raw.hasFgenCro === 'boolean' ? { hasFgenCro: raw.hasFgenCro } : {}),
    ...(typeof raw.hasCrossCheck === 'boolean' ? { hasCrossCheck: raw.hasCrossCheck } : {}),
    ...(typeof raw.colorCodeTargetId === 'string' ? { colorCodeTargetId: raw.colorCodeTargetId } : {}),
    ...(typeof raw.variableLoadId === 'string' ? { variableLoadId: raw.variableLoadId } : {}),
    ...(domainExtras as Partial<PracticalBenchPreset>),
    components,
    assistedWires,
    schematicHints,
    plotSpec,
    guidedSteps,
  };

  return {
    ok: true,
    preset,
    metadata: {
      schemaVersion: COMMUNITY_SCHEMA_VERSION,
      manualTitle,
      videoUrl,
      videoTitle,
    },
    warnings,
  };
}

/**
 * Serializes a PracticalBenchPreset or web ExperimentSpec into a compact community JSON document
 * matching schemaVersion "1.0" (emitting only relevant domain configuration blocks).
 */
export function exportPresetToJson(
  preset: PracticalBenchPreset & {
    manualTitle?: string;
    videoUrl?: string;
    videoTitle?: string;
    initialPsu?: { ch1: { coarseV: number; fineV: number; powerOn: boolean }; ch2: { coarseV: number; fineV: number; powerOn: boolean } };
    initialDmm?: { mode: DmmMode };
  },
  metadataOverrides?: Partial<Omit<CommunityMetadata, 'schemaVersion'>>,
): string {
  const initialCh1V =
    typeof preset.initialCh1V === 'number'
      ? preset.initialCh1V
      : preset.initialPsu
        ? Number((preset.initialPsu.ch1.coarseV + preset.initialPsu.ch1.fineV).toFixed(2))
        : 5;
  const initialCh2V =
    typeof preset.initialCh2V === 'number'
      ? preset.initialCh2V
      : preset.initialPsu
        ? Number((preset.initialPsu.ch2.coarseV + preset.initialPsu.ch2.fineV).toFixed(2))
        : 0;

  const domainExtras: Record<string, unknown> = {};
  const presetRecord = preset as unknown as Record<string, unknown>;
  const primaryKey = BENCH_TO_PRIMARY_KEY[preset.benchType];
  if (primaryKey && Object.hasOwn(presetRecord, primaryKey) && presetRecord[primaryKey] !== undefined) {
    domainExtras[primaryKey] = presetRecord[primaryKey];
  }
  if (
    (preset.hasFgenCro || preset.benchType === 'breadboard') &&
    Object.hasOwn(presetRecord, 'initialFgen') &&
    presetRecord.initialFgen !== undefined
  ) {
    domainExtras.initialFgen = presetRecord.initialFgen;
  }

  const doc: CommunityExperimentDocument = {
    schemaVersion: COMMUNITY_SCHEMA_VERSION,
    id: preset.id,
    shortCode: preset.shortCode,
    title: preset.title,
    manualTitle: metadataOverrides?.manualTitle ?? preset.manualTitle ?? preset.title,
    subject: preset.subject,
    benchType: preset.benchType,
    defaultCamera: preset.defaultCamera,
    videoUrl: metadataOverrides?.videoUrl ?? preset.videoUrl ?? 'https://www.youtube.com/',
    videoTitle: metadataOverrides?.videoTitle ?? preset.videoTitle ?? preset.title,
    formulaNote: preset.formulaNote,
    initialCh1V,
    initialCh1PowerOn: preset.initialCh1PowerOn ?? preset.initialPsu?.ch1.powerOn ?? true,
    initialCh2V,
    ch2PowerOn: preset.ch2PowerOn ?? preset.initialPsu?.ch2.powerOn ?? false,
    initialDmmMode: preset.initialDmmMode ?? preset.initialDmm?.mode ?? 'DC_VOLTS',
    ...(preset.hasFgenCro !== undefined ? { hasFgenCro: preset.hasFgenCro } : {}),
    ...(preset.hasCrossCheck !== undefined ? { hasCrossCheck: preset.hasCrossCheck } : {}),
    ...(preset.colorCodeTargetId !== undefined ? { colorCodeTargetId: preset.colorCodeTargetId } : {}),
    ...(preset.variableLoadId !== undefined ? { variableLoadId: preset.variableLoadId } : {}),
    ...(domainExtras as Partial<PracticalBenchPreset>),
    components: preset.components,
    assistedWires: preset.assistedWires,
    schematicHints: preset.schematicHints,
    plotSpec: preset.plotSpec,
    guidedSteps: preset.guidedSteps,
  };

  return JSON.stringify(doc, null, 2);
}
