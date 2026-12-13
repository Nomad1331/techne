import { useMemo } from 'react';
import {
  EM_SPECIMENS,
  recoverDFromSaedRingNm,
  solveElectronMicroscope,
  type EmSpecimenId,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

const MAG_STEPS = [500, 2000, 5000, 20000, 50000];
const APERTURE_STEPS = [30, 50, 100, 150];

// Multi-scale crystal/nanoparticle population spanning both wide low-mag fields (+/- 25 um) & ultra-high 50kX TEM nanoregions (+/- 0.8 um)
const MICRO_GRAINS = [
  ...Array.from({ length: 14 }).map((_, i) => ({
    id: i,
    xUm: ((i * 0.43) % 1.45) - 0.72,
    yUm: ((i * 0.61) % 1.45) - 0.72,
    rNm: 26 + (i % 4) * 14,
    zBright: i % 2 === 0,
  })),
  ...Array.from({ length: 14 }).map((_, i) => ({
    id: 100 + i,
    xUm: ((i * 7.3) % 18) - 9,
    yUm: ((i * 5.9) % 16) - 8,
    rNm: 220 + (i % 5) * 90,
    zBright: i % 3 === 0,
  })),
];

export function ElectronScopePanel() {
  const { electronScope, updateElectronScope, recordTrial } = useLab();
  const isTem = electronScope.scope === 'TEM';
  const spec = EM_SPECIMENS[electronScope.specimenId as EmSpecimenId];

  const sol = useMemo(
    () =>
      solveElectronMicroscope({
        scope: electronScope.scope,
        specimenId: electronScope.specimenId as EmSpecimenId,
        beamKv: electronScope.beamKv,
        workingDistanceMm: electronScope.workingDistanceMm,
        condenserPct: electronScope.condenserPct,
        objectiveFocusPct: electronScope.objectiveFocusPct,
        stigmatorX: electronScope.stigmatorX,
        stigmatorY: electronScope.stigmatorY,
        apertureUm: electronScope.apertureUm,
        magnification: electronScope.magnification,
        stageXUm: electronScope.stageXUm,
        stageYUm: electronScope.stageYUm,
        detectorMode: electronScope.detectorMode,
        temMode: electronScope.temMode,
        cameraLengthMm: electronScope.cameraLengthMm,
      }),
    [electronScope],
  );

  const inFocus = Math.abs(sol.defocusDeltaPct) <= 2.5 && sol.astigmatismError <= 2.0;
  // Physical field conversion: 160 px viewport spans sol.fieldWidthUm -> authentic magnification zoom
  const pxPerUm = 160 / sol.fieldWidthUm;
  const stageShiftUmX = (electronScope.stageXUm / 40) * (sol.fieldWidthUm * 0.4);
  const stageShiftUmY = (electronScope.stageYUm / 40) * (sol.fieldWidthUm * 0.4);
  // Fixed TEM camera screen calibration (24 mm radius -> 78 px) so L & kV visibly resize SAED rings
  const saedScalePxPerMm = 78 / 24;
  const scaleBarUm = (36 / 160) * sol.fieldWidthUm;
  const scaleLabel =
    isTem && electronScope.temMode === 'SAED'
      ? `${(36 / saedScalePxPerMm).toFixed(1)} mm`
      : scaleBarUm < 1
        ? `${Math.round(scaleBarUm * 1000)} nm`
        : `${scaleBarUm.toFixed(2)} µm`;
  const filterId = `em-psf-${electronScope.scope}`;

  // Modulate BSE atomic-number Z-contrast strength proportionally from computed bseContrastRatio
  const zGain = Math.max(0.2, Math.min(1, (sol.bseContrastRatio - 1) / 1.8));
  const brightGrey = Math.round(145 + zGain * 108);
  const darkGrey = Math.round(105 - zGain * 42);
  const brightHex = `rgb(${brightGrey},${brightGrey},${brightGrey})`;
  const darkHex = `rgb(${darkGrey},${darkGrey},${darkGrey})`;

  return (
    <div
      style={{
        border: '1px solid rgba(56, 189, 248, 0.35)',
        borderRadius: 5,
        background: '#0d131a',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-electron-scope"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--trace)' }}>
          {isTem ? 'AP-11 · TEM IMAGING & SAED DIFFRACTION' : 'AP-08 · SEM ELECTRON OPTICS CONSOLE'}
        </span>
        <span
          className="mono"
          data-testid="em-focus-badge"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: inFocus ? '#22e56b' : '#f59e0b',
          }}
        >
          {inFocus ? `SHARP FOCUS (${sol.effResolutionNm.toFixed(1)} nm)` : `DEFOCUS Δ=${sol.defocusDeltaPct.toFixed(1)}% · Res ${sol.effResolutionNm.toFixed(1)} nm`}
        </span>
      </div>

      {/* Live Procedural Micrograph OR SAED Diffraction Pattern SVG */}
      <div style={{ display: 'grid', gridTemplateColumns: '174px 1fr', gap: 10, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
          <svg
            width={170}
            height={170}
            viewBox="0 0 170 170"
            data-testid="em-viewport-svg"
            style={{
              background: isTem ? '#031208' : '#05080d',
              borderRadius: isTem ? '50%' : 4,
              border: '1.5px solid #475569',
            }}
          >
            <defs>
              <filter id={filterId} filterUnits="userSpaceOnUse" x="-40" y="-40" width="250" height="250">
                <feGaussianBlur stdDeviation={`${sol.blurPxX.toFixed(2)} ${sol.blurPxY.toFixed(2)}`} />
              </filter>
              <clipPath id={`${filterId}-clip`}>
                {isTem ? <circle cx={85} cy={85} r={80} /> : <rect x={2} y={2} width={166} height={166} rx={3} />}
              </clipPath>
            </defs>

            <g clipPath={`url(#${filterId}-clip)`}>
              {isTem && electronScope.temMode === 'SAED' ? (
                <g>
                  <circle cx={85} cy={85} r={80} fill="#04190c" />
                  {/* Transmitted Direct Beam Spot (000) */}
                  <circle cx={85} cy={85} r={4.5} fill="#bbf7d0" />
                  {sol.saedRings.map((ring) => (
                    <circle
                      key={ring.hkl}
                      data-testid={`saed-ring-${ring.hkl}`}
                      cx={85}
                      cy={85}
                      r={ring.radiusMm * saedScalePxPerMm}
                      fill="none"
                      stroke="#4ade80"
                      strokeOpacity={0.45 + ring.relIntensity * 0.55}
                      strokeWidth={1.7}
                      filter={`url(#${filterId})`}
                    />
                  ))}
                  <text x={85} y={22} textAnchor="middle" fill="#86efac" fontSize={8} fontFamily="IBM Plex Mono, monospace">
                    SAED L={electronScope.cameraLengthMm}mm
                  </text>
                </g>
              ) : (
                <g>
                  <rect
                    x={0}
                    y={0}
                    width={170}
                    height={170}
                    fill={isTem ? '#0a3319' : electronScope.detectorMode === 'BSE' ? '#111827' : '#1e293b'}
                  />
                  {/* Micrograph Crystals shifted proportionally by Stage (X, Y) and zoomed smoothly */}
                  <g filter={`url(#${filterId})`}>
                    {MICRO_GRAINS.map((g) => {
                      const cx = 85 + (g.xUm - stageShiftUmX) * pxPerUm;
                      const cy = 85 + (g.yUm - stageShiftUmY) * pxPerUm;
                      const rad = (g.rNm * 1e-3) * pxPerUm;
                      if (rad < 1.3 || rad > 65) return null;
                      const fill = isTem
                        ? g.zBright
                          ? '#022c12'
                          : '#14532d'
                        : electronScope.detectorMode === 'BSE'
                          ? g.zBright
                            ? brightHex
                            : darkHex
                          : g.zBright
                            ? '#cbd5e1'
                            : '#94a3b8';
                      return (
                        <circle
                          key={g.id}
                          cx={cx}
                          cy={cy}
                          r={rad}
                          fill={fill}
                          stroke={electronScope.detectorMode === 'SE' && !isTem ? '#f1f5f9' : 'none'}
                          strokeWidth={electronScope.detectorMode === 'SE' && !isTem ? 1.1 : 0}
                        />
                      );
                    })}
                  </g>
                </g>
              )}
            </g>
            {/* Centered Safe Scale Bar fully inside both square SEM and circular TEM frames */}
            <line x1={67} y1={154} x2={103} y2={154} stroke="#f8fafc" strokeWidth={2} />
            <text x={85} y={147} textAnchor="middle" fill="#f8fafc" fontSize={7.5} fontFamily="IBM Plex Mono, monospace">
              {scaleLabel}
            </text>
          </svg>
          <span className="mono" style={{ fontSize: 10, color: '#94a3b8' }}>
            {spec.label}
          </span>
        </div>

        {/* Specimen & Detector / TEM Mode Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {(['au_nanoparticles', 'al_cu_grain', 'si_microchip'] as EmSpecimenId[]).map((id) => (
              <button
                key={id}
                type="button"
                className="btn mono"
                data-testid={`em-spec-${id}`}
                style={{
                  padding: '2px 6px',
                  fontSize: 10,
                  borderColor: electronScope.specimenId === id ? '#3fe4ff' : 'var(--rule)',
                }}
                onClick={() => updateElectronScope({ specimenId: id })}
              >
                {id === 'au_nanoparticles' ? 'Au NPs' : id === 'al_cu_grain' ? 'Al-Cu' : 'Si / W'}
              </button>
            ))}
          </div>

          {!isTem ? (
            <div style={{ display: 'flex', gap: 5 }}>
              {(['SE', 'BSE'] as const).map((det) => (
                <button
                  key={det}
                  type="button"
                  className="btn mono"
                  data-testid={`sem-det-${det}`}
                  style={{
                    padding: '3px 8px',
                    fontSize: 10.5,
                    borderColor: electronScope.detectorMode === det ? '#f59e0b' : 'var(--rule)',
                  }}
                  onClick={() => updateElectronScope({ detectorMode: det })}
                >
                  {det === 'SE' ? 'SE (Topography)' : `BSE (Z=${spec.inclusionZ} vs ${spec.matrixZ})`}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 5 }}>
              {(['BRIGHT_FIELD', 'SAED'] as const).map((tm) => (
                <button
                  key={tm}
                  type="button"
                  className="btn mono"
                  data-testid={`tem-mode-${tm}`}
                  style={{
                    padding: '3px 8px',
                    fontSize: 10.5,
                    borderColor: electronScope.temMode === tm ? '#c084fc' : 'var(--rule)',
                  }}
                  onClick={() => updateElectronScope({ temMode: tm })}
                >
                  {tm === 'BRIGHT_FIELD' ? 'Bright-Field Imaging' : 'SAED Diffraction Rings'}
                </button>
              ))}
            </div>
          )}

          {/* Beam kV & Working Distance / Camera Length */}
          <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
            HV Beam Energy: {electronScope.beamKv} kV (λₑ = {sol.wavelengthPm.toFixed(3)} pm)
            <input
              type="range"
              min={isTem ? 80 : 5}
              max={isTem ? 200 : 30}
              step={isTem ? 20 : 1}
              data-testid="em-kv-slider"
              value={electronScope.beamKv}
              onChange={(e) => updateElectronScope({ beamKv: Number(e.target.value) })}
            />
          </label>

          {!isTem ? (
            <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
              Working Distance WD: {electronScope.workingDistanceMm} mm (R_KO = {sol.kanayaRangeUm.toFixed(2)} µm)
              <input
                type="range"
                min={5}
                max={25}
                step={1}
                data-testid="sem-wd-slider"
                value={electronScope.workingDistanceMm}
                onChange={(e) => updateElectronScope({ workingDistanceMm: Number(e.target.value) })}
              />
            </label>
          ) : (
            <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
              SAED Camera Length L: {electronScope.cameraLengthMm} mm
              <input
                type="range"
                min={200}
                max={1200}
                step={50}
                data-testid="tem-cam-slider"
                value={electronScope.cameraLengthMm}
                onChange={(e) => updateElectronScope({ cameraLengthMm: Number(e.target.value) })}
              />
            </label>
          )}

          {/* Objective Focus & Stigmator Astigmatism Correction */}
          <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
            Objective Focus: {electronScope.objectiveFocusPct.toFixed(1)}% (Target {sol.optimalFocusPct.toFixed(1)}%)
            <input
              type="range"
              min={10}
              max={90}
              step={0.5}
              data-testid="em-focus-slider"
              value={electronScope.objectiveFocusPct}
              onChange={(e) => updateElectronScope({ objectiveFocusPct: Number(e.target.value) })}
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
              Stig X: {electronScope.stigmatorX}
              <input
                type="range"
                min={-15}
                max={15}
                step={1}
                data-testid="em-stigx-slider"
                value={electronScope.stigmatorX}
                onChange={(e) => updateElectronScope({ stigmatorX: Number(e.target.value) })}
              />
            </label>
            <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
              Stig Y: {electronScope.stigmatorY}
              <input
                type="range"
                min={-15}
                max={15}
                step={1}
                data-testid="em-stigy-slider"
                value={electronScope.stigmatorY}
                onChange={(e) => updateElectronScope({ stigmatorY: Number(e.target.value) })}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Magnification, Aperture, Condenser, Stage X/Y & SAED Table */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>Mag:</span>
        {MAG_STEPS.map((m) => (
          <button
            key={m}
            type="button"
            className="btn mono"
            data-testid={`em-mag-${m}`}
            style={{ padding: '2px 6px', fontSize: 10, borderColor: electronScope.magnification === m ? '#3fe4ff' : 'var(--rule)' }}
            onClick={() => updateElectronScope({ magnification: m })}
          >
            {m >= 1000 ? `${m / 1000}k×` : `${m}×`}
          </button>
        ))}

        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)', marginLeft: 4 }}>Ap:</span>
        {APERTURE_STEPS.map((ap) => (
          <button
            key={ap}
            type="button"
            className="btn mono"
            data-testid={`em-ap-${ap}`}
            style={{ padding: '2px 5px', fontSize: 10, borderColor: electronScope.apertureUm === ap ? '#fbbf24' : 'var(--rule)' }}
            onClick={() => updateElectronScope({ apertureUm: ap })}
          >
            {ap}µm
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
        <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
          Condenser {electronScope.condenserPct}%
          <input
            type="range"
            min={20}
            max={100}
            step={5}
            value={electronScope.condenserPct}
            onChange={(e) => updateElectronScope({ condenserPct: Number(e.target.value) })}
          />
        </label>
        <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
          Stage X {electronScope.stageXUm}µm
          <input
            type="range"
            min={-40}
            max={40}
            step={2}
            value={electronScope.stageXUm}
            onChange={(e) => updateElectronScope({ stageXUm: Number(e.target.value) })}
          />
        </label>
        <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
          Stage Y {electronScope.stageYUm}µm
          <input
            type="range"
            min={-40}
            max={40}
            step={2}
            value={electronScope.stageYUm}
            onChange={(e) => updateElectronScope({ stageYUm: Number(e.target.value) })}
          />
        </label>
      </div>

      {isTem && electronScope.temMode === 'SAED' ? (
        <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 6 }}>
          <table className="mono" style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse' }} data-testid="saed-rings-table">
            <thead>
              <tr style={{ color: 'var(--ink-dim)', borderBottom: '1px solid var(--rule-soft)' }}>
                <th align="left">Plane (hkl)</th>
                <th align="right">Radius R (mm)</th>
                <th align="right">d_hkl Recovered (nm)</th>
              </tr>
            </thead>
            <tbody>
              {sol.saedRings.slice(0, 4).map((r) => (
                <tr key={r.hkl}>
                  <td style={{ color: '#4ade80' }}>{r.hkl}</td>
                  <td align="right">{r.radiusMm.toFixed(3)}</td>
                  <td align="right">
                    {recoverDFromSaedRingNm({
                      ringRadiusMm: r.radiusMm,
                      cameraLengthMm: electronScope.cameraLengthMm,
                      beamKv: electronScope.beamKv,
                    }).toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }} data-testid="em-telemetry">
          {isTem
            ? electronScope.temMode === 'SAED'
              ? `R₁₁₁ = ${(sol.saedRings[0]?.radiusMm ?? 0).toFixed(2)} mm · d₁₁₁ = ${(sol.saedRings[0]?.dNm ?? 0).toFixed(4)} nm`
              : `TEM Bright-Field · Res = ${sol.effResolutionNm.toFixed(2)} nm · λₑ = ${sol.wavelengthPm.toFixed(2)} pm`
            : `BSE η ratio ${sol.bseContrastRatio.toFixed(2)}× · Blur σ = ${sol.blurTotalPx.toFixed(2)} px`}
        </span>
        <button
          type="button"
          className="btn btn-primary mono"
          data-testid="em-record-btn"
          style={{ padding: '3px 9px', fontSize: 10.5 }}
          onClick={() =>
            recordTrial(
              isTem
                ? {
                    psuCh1V: electronScope.cameraLengthMm,
                    dmmValue: Number((sol.saedRings[0]?.radiusMm ?? 0).toFixed(3)),
                    dmmUnit: 'mm',
                    wavelengthLabel: `${electronScope.specimenId} · ${electronScope.temMode} · ${electronScope.beamKv}kV`,
                  }
                : {
                    psuCh1V: electronScope.objectiveFocusPct,
                    dmmValue: Number(sol.effResolutionNm.toFixed(2)),
                    dmmUnit: 'nm',
                    wavelengthLabel: `${electronScope.specimenId} · ${electronScope.detectorMode} · ${electronScope.beamKv}kV`,
                  },
            )
          }
        >
          {isTem ? (electronScope.temMode === 'SAED' ? 'Capture SAED Ring' : 'Capture TEM Trial') : 'Capture Focus Point'}
        </button>
      </div>
    </div>
  );
}
