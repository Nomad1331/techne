import { ELEMENTARY_CHARGE_C, PLANCK_TRUE_J_S, SPEED_OF_LIGHT_M_S } from '../optics/interference.js';

export const ELECTRON_MASS_KG = 9.1093837015e-31;

export type ScopeKind = 'SEM' | 'TEM';
export type SemDetectorMode = 'SE' | 'BSE';
export type TemViewMode = 'BRIGHT_FIELD' | 'SAED';
export type EmSpecimenId = 'au_nanoparticles' | 'al_cu_grain' | 'si_microchip';

export interface SaedPlane {
  hkl: string;
  dNm: number;
  relIntensity: number;
}

export interface EmSpecimenSpec {
  id: EmSpecimenId;
  label: string;
  matrixName: string;
  matrixZ: number;
  matrixAtomicMass: number;
  matrixDensityGCm3: number;
  inclusionName: string;
  inclusionZ: number;
  crystalStructure: 'FCC' | 'Diamond-Cubic';
  latticeConstantNm: number;
  planes: SaedPlane[];
}

export const EM_SPECIMENS: Record<EmSpecimenId, EmSpecimenSpec> = {
  au_nanoparticles: {
    id: 'au_nanoparticles',
    label: 'Au Nanoparticles on Carbon Film',
    matrixName: 'Amorphous Carbon',
    matrixZ: 6,
    matrixAtomicMass: 12.01,
    matrixDensityGCm3: 2.0,
    inclusionName: 'Gold (Au)',
    inclusionZ: 79,
    crystalStructure: 'FCC',
    latticeConstantNm: 0.40782,
    planes: [
      { hkl: '(111)', dNm: 0.40782 / Math.sqrt(3), relIntensity: 1.0 },
      { hkl: '(200)', dNm: 0.40782 / 2, relIntensity: 0.56 },
      { hkl: '(220)', dNm: 0.40782 / Math.sqrt(8), relIntensity: 0.36 },
      { hkl: '(311)', dNm: 0.40782 / Math.sqrt(11), relIntensity: 0.34 },
      { hkl: '(222)', dNm: 0.40782 / Math.sqrt(12), relIntensity: 0.14 },
    ],
  },
  al_cu_grain: {
    id: 'al_cu_grain',
    label: 'Al-Cu Grain Boundary Alloy',
    matrixName: 'Aluminium (Al)',
    matrixZ: 13,
    matrixAtomicMass: 26.98,
    matrixDensityGCm3: 2.7,
    inclusionName: 'Copper Precipitate (Cu)',
    inclusionZ: 29,
    crystalStructure: 'FCC',
    latticeConstantNm: 0.40495,
    planes: [
      { hkl: '(111)', dNm: 0.40495 / Math.sqrt(3), relIntensity: 1.0 },
      { hkl: '(200)', dNm: 0.40495 / 2, relIntensity: 0.52 },
      { hkl: '(220)', dNm: 0.40495 / Math.sqrt(8), relIntensity: 0.28 },
      { hkl: '(311)', dNm: 0.40495 / Math.sqrt(11), relIntensity: 0.25 },
    ],
  },
  si_microchip: {
    id: 'si_microchip',
    label: 'Polycrystalline Si / W Via',
    matrixName: 'Silicon (Si)',
    matrixZ: 14,
    matrixAtomicMass: 28.09,
    matrixDensityGCm3: 2.33,
    inclusionName: 'Tungsten Via (W)',
    inclusionZ: 74,
    crystalStructure: 'Diamond-Cubic',
    latticeConstantNm: 0.54309,
    planes: [
      { hkl: '(111)', dNm: 0.54309 / Math.sqrt(3), relIntensity: 1.0 },
      { hkl: '(220)', dNm: 0.54309 / Math.sqrt(8), relIntensity: 0.62 },
      { hkl: '(311)', dNm: 0.54309 / Math.sqrt(11), relIntensity: 0.35 },
      { hkl: '(400)', dNm: 0.54309 / 4, relIntensity: 0.16 },
    ],
  },
};

export interface ElectronColumnInput {
  scope: ScopeKind;
  specimenId: EmSpecimenId;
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
  detectorMode?: SemDetectorMode;
  temMode?: TemViewMode;
  cameraLengthMm?: number;
}

export interface SaedRingComputed {
  hkl: string;
  dNm: number;
  radiusMm: number;
  relIntensity: number;
}

export interface ElectronColumnResult {
  wavelengthPm: number;
  wavelengthNm: number;
  kanayaRangeUm: number;
  optimalFocusPct: number;
  defocusDeltaPct: number;
  astigmatismError: number;
  blurPxX: number;
  blurPxY: number;
  blurTotalPx: number;
  sharpnessScore: number;
  effResolutionNm: number;
  bseContrastRatio: number;
  fieldWidthUm: number;
  saedRings: SaedRingComputed[];
}

/** Relativistic electron de Broglie wavelength in picometers (pm). */
export function electronWavelengthPm(acceleratingKv: number): number {
  const safeKv = Number.isFinite(acceleratingKv) ? Math.max(0.5, acceleratingKv) : 10;
  const vVolts = safeKv * 1000;
  const eV = ELEMENTARY_CHARGE_C * vVolts;
  const restEnergyJ = ELECTRON_MASS_KG * SPEED_OF_LIGHT_M_S * SPEED_OF_LIGHT_M_S;
  const denom = Math.sqrt(2 * ELECTRON_MASS_KG * eV * (1 + eV / (2 * restEnergyJ)));
  return (PLANCK_TRUE_J_S / denom) * 1e12;
}

/** Kanaya-Okayama primary electron interaction depth (um) inside specimen matrix. */
export function kanayaOkayamaRangeUm(beamKv: number, specimen: EmSpecimenSpec): number {
  const safeKv = Number.isFinite(beamKv) ? Math.max(0.5, beamKv) : 10;
  return (
    (0.0276 * specimen.matrixAtomicMass * Math.pow(safeKv, 1.67)) /
    (specimen.matrixDensityGCm3 * Math.pow(specimen.matrixZ, 0.89))
  );
}

export const ASTIG_TARGET_X = 4;
export const ASTIG_TARGET_Y = -3;

export function solveElectronMicroscope(input: ElectronColumnInput): ElectronColumnResult {
  const specimen = EM_SPECIMENS[input.specimenId] ?? EM_SPECIMENS.au_nanoparticles;
  const beamKv = Number.isFinite(input.beamKv) ? Math.max(1, input.beamKv) : input.scope === 'SEM' ? 15 : 200;
  const wdMm = Number.isFinite(input.workingDistanceMm) ? Math.max(2, input.workingDistanceMm) : 10;
  const cond = Number.isFinite(input.condenserPct) ? Math.max(10, Math.min(100, input.condenserPct)) : 50;
  const objFocus = Number.isFinite(input.objectiveFocusPct) ? Math.max(0, Math.min(100, input.objectiveFocusPct)) : 50;
  const stigX = Number.isFinite(input.stigmatorX) ? input.stigmatorX : 0;
  const stigY = Number.isFinite(input.stigmatorY) ? input.stigmatorY : 0;
  const apUm = Number.isFinite(input.apertureUm) ? Math.max(10, input.apertureUm) : 50;
  const mag = Number.isFinite(input.magnification) ? Math.max(100, input.magnification) : 5000;
  const camL = Number.isFinite(input.cameraLengthMm) ? Math.max(100, input.cameraLengthMm!) : 600;

  const wlPm = electronWavelengthPm(beamKv);
  const wlNm = wlPm * 1e-3;
  const koRange = kanayaOkayamaRangeUm(beamKv, specimen);

  // Authentic objective lens focus coupling to working distance & beam stiffness (kV)
  const rawOptFocus =
    input.scope === 'SEM'
      ? 50 + (wdMm - 10) * 1.4 - (beamKv - 15) * 0.35
      : 52 - (beamKv - 120) * 0.08;
  const optimalFocusPct = Math.max(12, Math.min(88, Number(rawOptFocus.toFixed(2))));

  const defocusDeltaPct = objFocus - optimalFocusPct;
  const errX = stigX - ASTIG_TARGET_X;
  const errY = stigY - ASTIG_TARGET_Y;
  const astigmatismError = Math.hypot(errX, errY);

  // Aperture diffraction (small ap) + spherical aberration (large ap) + condenser spot broadening across full 20..100% range
  const apRatio = apUm / 50;
  const apertureAberration = 0.055 * (apRatio * apRatio + 1 / Math.max(0.4, apRatio) - 2);
  const condSpotTerm = 0.012 * Math.max(0, cond - 20);
  const baseDefocusBlur = Math.abs(defocusDeltaPct) * (0.28 + 0.04 * apRatio);
  const blurPxX = Math.max(0.2, 0.25 + condSpotTerm + apertureAberration + baseDefocusBlur + Math.abs(errX) * 0.24);
  const blurPxY = Math.max(0.2, 0.25 + condSpotTerm + apertureAberration + baseDefocusBlur + Math.abs(errY) * 0.24);
  const blurTotalPx = Math.hypot(blurPxX, blurPxY) / Math.SQRT2;

  const sharpnessScore = Math.max(0, Math.min(1, Math.exp(-blurTotalPx * 0.19)));
  const diffractionLimitNm = input.scope === 'TEM' ? wlNm / 0.012 + 0.14 : 1.8 + 18 / beamKv;
  const effResolutionNm =
    diffractionLimitNm *
    (1 + Math.abs(defocusDeltaPct) * 0.45 + astigmatismError * 0.25 + 0.01 * Math.max(0, cond - 20) + apertureAberration);

  // Backscattered electron coefficient eta ~ 0.06 * ln(Z) - 0.04 (monotonically grows with Z)
  const etaInclusion = Math.max(0.05, -0.04 + 0.115 * Math.log(specimen.inclusionZ));
  const etaMatrix = Math.max(0.03, -0.04 + 0.115 * Math.log(specimen.matrixZ));
  const bseContrastRatio = etaInclusion / Math.max(0.02, etaMatrix);

  const fieldWidthUm = 100000 / mag; // 10 cm Polaroid/screen width / magnification

  // SAED Ring Law: R_hkl = L * lambda_e / d_hkl
  const saedRings: SaedRingComputed[] = specimen.planes.map((pl) => ({
    hkl: pl.hkl,
    dNm: pl.dNm,
    radiusMm: (camL * wlNm) / pl.dNm,
    relIntensity: pl.relIntensity,
  }));

  return {
    wavelengthPm: wlPm,
    wavelengthNm: wlNm,
    kanayaRangeUm: koRange,
    optimalFocusPct,
    defocusDeltaPct,
    astigmatismError,
    blurPxX,
    blurPxY,
    blurTotalPx,
    sharpnessScore,
    effResolutionNm,
    bseContrastRatio,
    fieldWidthUm,
    saedRings,
  };
}

/** Recover interplanar crystal spacing d_hkl (nm) from measured SAED ring radius & column params. */
export function recoverDFromSaedRingNm(params: {
  ringRadiusMm: number;
  cameraLengthMm: number;
  beamKv: number;
}): number {
  if (
    !Number.isFinite(params.ringRadiusMm) ||
    !Number.isFinite(params.cameraLengthMm) ||
    !Number.isFinite(params.beamKv) ||
    params.ringRadiusMm <= 0 ||
    params.cameraLengthMm <= 0 ||
    params.beamKv <= 0
  ) {
    return 0;
  }
  const wlNm = electronWavelengthPm(Math.max(1, params.beamKv)) * 1e-3;
  return (params.cameraLengthMm * wlNm) / params.ringRadiusMm;
}
