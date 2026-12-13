import { describe, expect, it } from 'vitest';
import {
  ASTIG_TARGET_X,
  ASTIG_TARGET_Y,
  EM_SPECIMENS,
  electronWavelengthPm,
  kanayaOkayamaRangeUm,
  recoverDFromSaedRingNm,
  solveElectronMicroscope,
} from '../src/index.js';

describe('Brick 15 Electron Microscopy Physics (AP-08 SEM & AP-11 TEM)', () => {
  it('computes relativistic de Broglie wavelength and Kanaya-Okayama penetration depth accurately', () => {
    const wl200 = electronWavelengthPm(200);
    const wl100 = electronWavelengthPm(100);
    const wl20 = electronWavelengthPm(20);
    expect(wl200).toBeCloseTo(2.508, 2);
    expect(wl100).toBeCloseTo(3.701, 2);
    expect(wl20).toBeCloseTo(8.589, 2);

    const r5 = kanayaOkayamaRangeUm(5, EM_SPECIMENS.au_nanoparticles);
    const r25 = kanayaOkayamaRangeUm(25, EM_SPECIMENS.au_nanoparticles);
    expect(r25).toBeGreaterThan(r5 * 10);
  });

  it('reaches crisp focus minimum strictly at optimal objective focus + zero astigmatism', () => {
    const probe = solveElectronMicroscope({
      scope: 'SEM',
      specimenId: 'au_nanoparticles',
      beamKv: 15,
      workingDistanceMm: 10,
      condenserPct: 45,
      objectiveFocusPct: 50,
      stigmatorX: ASTIG_TARGET_X,
      stigmatorY: ASTIG_TARGET_Y,
      apertureUm: 50,
      magnification: 20000,
      stageXUm: 0,
      stageYUm: 0,
    });
    expect(Math.abs(probe.defocusDeltaPct)).toBeLessThan(0.01);
    expect(probe.astigmatismError).toBeCloseTo(0, 5);
    expect(probe.sharpnessScore).toBeGreaterThan(0.9);

    // KNOWN-BAD-RED: defocusing or leaving astigmatism off-null must degrade resolution & sharpness
    const defocused = solveElectronMicroscope({
      scope: 'SEM',
      specimenId: 'au_nanoparticles',
      beamKv: 15,
      workingDistanceMm: 10,
      condenserPct: 45,
      objectiveFocusPct: 22,
      stigmatorX: 0,
      stigmatorY: 0,
      apertureUm: 50,
      magnification: 20000,
      stageXUm: 0,
      stageYUm: 0,
    });
    expect(defocused.effResolutionNm).toBeGreaterThan(probe.effResolutionNm * 8);
    expect(defocused.sharpnessScore).toBeLessThan(probe.sharpnessScore * 0.4);
  });

  it('scales TEM SAED diffraction rings linearly with L*lambda_e and recovers lattice spacing d_hkl', () => {
    const tem80 = solveElectronMicroscope({
      scope: 'TEM',
      specimenId: 'au_nanoparticles',
      beamKv: 80,
      workingDistanceMm: 4,
      condenserPct: 45,
      objectiveFocusPct: 55,
      stigmatorX: ASTIG_TARGET_X,
      stigmatorY: ASTIG_TARGET_Y,
      apertureUm: 50,
      magnification: 50000,
      stageXUm: 0,
      stageYUm: 0,
      temMode: 'SAED',
      cameraLengthMm: 600,
    });

    const tem200 = solveElectronMicroscope({
      scope: 'TEM',
      specimenId: 'au_nanoparticles',
      beamKv: 200,
      workingDistanceMm: 4,
      condenserPct: 45,
      objectiveFocusPct: 55,
      stigmatorX: ASTIG_TARGET_X,
      stigmatorY: ASTIG_TARGET_Y,
      apertureUm: 50,
      magnification: 50000,
      stageXUm: 0,
      stageYUm: 0,
      temMode: 'SAED',
      cameraLengthMm: 600,
    });

    const tem200DoubleCam = solveElectronMicroscope({
      scope: 'TEM',
      specimenId: 'au_nanoparticles',
      beamKv: 200,
      workingDistanceMm: 4,
      condenserPct: 45,
      objectiveFocusPct: 55,
      stigmatorX: ASTIG_TARGET_X,
      stigmatorY: ASTIG_TARGET_Y,
      apertureUm: 50,
      magnification: 50000,
      stageXUm: 0,
      stageYUm: 0,
      temMode: 'SAED',
      cameraLengthMm: 1200,
    });

    // Ring radius scales as L * lambda_e
    expect(tem200.saedRings[0].radiusMm / tem80.saedRings[0].radiusMm).toBeCloseTo(
      tem200.wavelengthPm / tem80.wavelengthPm,
      5,
    );
    expect(tem200DoubleCam.saedRings[0].radiusMm).toBeCloseTo(tem200.saedRings[0].radiusMm * 2, 5);

    const recoveredD = recoverDFromSaedRingNm({
      ringRadiusMm: tem200.saedRings[0].radiusMm,
      cameraLengthMm: 600,
      beamKv: 200,
    });
    expect(recoveredD).toBeCloseTo(EM_SPECIMENS.au_nanoparticles.planes[0].dNm, 5);
    // Degenerate invalid ring guard
    expect(recoverDFromSaedRingNm({ ringRadiusMm: 0, cameraLengthMm: 600, beamKv: 200 })).toBe(0);

    // Multi-specimen SAED spacings (Al-Cu FCC & Si Diamond-Cubic) + monotonic BSE Z-contrast ratio + NaN/unknown guard
    const alCu = solveElectronMicroscope({
      scope: 'TEM',
      specimenId: 'al_cu_grain',
      beamKv: 200,
      workingDistanceMm: 4,
      condenserPct: 45,
      objectiveFocusPct: 46,
      stigmatorX: ASTIG_TARGET_X,
      stigmatorY: ASTIG_TARGET_Y,
      apertureUm: 50,
      magnification: 50000,
      stageXUm: 0,
      stageYUm: 0,
      temMode: 'SAED',
      cameraLengthMm: 600,
    });
    const siChip = solveElectronMicroscope({
      scope: 'SEM',
      specimenId: 'si_microchip',
      beamKv: 15,
      workingDistanceMm: 10,
      condenserPct: 45,
      objectiveFocusPct: 50,
      stigmatorX: ASTIG_TARGET_X,
      stigmatorY: ASTIG_TARGET_Y,
      apertureUm: 50,
      magnification: 20000,
      stageXUm: 0,
      stageYUm: 0,
    });
    expect(siChip.saedRings[0].hkl).toBe('(111)');
    expect(siChip.saedRings[1].hkl).toBe('(220)'); // diamond-cubic forbidden (200) omitted
    expect(tem200.bseContrastRatio).toBeGreaterThan(siChip.bseContrastRatio);
    expect(siChip.bseContrastRatio).toBeGreaterThan(alCu.bseContrastRatio);

    const safeNan = solveElectronMicroscope({
      scope: 'SEM',
      specimenId: 'invalid_spec' as never,
      beamKv: Number.NaN,
      workingDistanceMm: Number.NaN,
      condenserPct: Number.NaN,
      objectiveFocusPct: Number.NaN,
      stigmatorX: Number.NaN,
      stigmatorY: Number.NaN,
      apertureUm: Number.NaN,
      magnification: Number.NaN,
      stageXUm: 0,
      stageYUm: 0,
    });
    expect(Number.isFinite(safeNan.effResolutionNm)).toBe(true);
  });
});
