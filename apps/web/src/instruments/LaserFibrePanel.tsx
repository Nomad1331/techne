import { useMemo } from 'react';
import { solveDiffractionGrating, solveOpticalFibreNA } from '@techne/engine';
import { useLab } from '../store/labStore.js';

const LASER_SOURCES = [
  { nm: 632.8, label: '632.8 nm He-Ne', hex: '#ef4444' },
  { nm: 532, label: '532 nm DPSS', hex: '#22c55e' },
  { nm: 405, label: '405 nm Violet', hex: '#8b5cf6' },
];

const FIBRE_PRESETS = [
  { id: 'pmma', label: 'PMMA Step-Index (n1=1.492, n2=1.417)', n1: 1.492, n2: 1.417 },
  { id: 'silica', label: 'Silica Telecom (n1=1.462, n2=1.446)', n1: 1.462, n2: 1.446 },
];

export function LaserFibrePanel() {
  const { experimentId, laser, updateLaser, recordTrial } = useLab();
  const isDiff = laser.mode === 'diffraction';

  const diffRes = useMemo(
    () =>
      solveDiffractionGrating({
        wavelengthNm: laser.wavelengthNm,
        linesPerMm: laser.linesPerMm,
        screenDistanceCm: laser.screenDistanceCm,
      }),
    [laser.wavelengthNm, laser.linesPerMm, laser.screenDistanceCm],
  );

  const fibreRes = useMemo(
    () =>
      solveOpticalFibreNA({
        n1Core: laser.n1Core,
        n2Cladding: laser.n2Cladding,
        screenDistanceMm: laser.fibreScreenMm,
      }),
    [laser.n1Core, laser.n2Cladding, laser.fibreScreenMm],
  );

  const firstOrder = diffRes.orders.find((o) => o.orderM === 1);

  return (
    <div
      style={{
        border: '1px solid rgba(56, 189, 248, 0.32)',
        borderRadius: 5,
        background: '#0d131a',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-optics-laser"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--trace)' }}>
          {experimentId} · {isDiff ? 'LASER DIFFRACTION GRATING' : 'OPTICAL FIBRE NUMERICAL APERTURE'}
        </span>
        <span className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }}>
          λ = {laser.wavelengthNm} nm
        </span>
      </div>

      {/* Switchable Laser Wavelengths */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>Laser Diode:</span>
        {LASER_SOURCES.map((src) => {
          const active = Math.abs(laser.wavelengthNm - src.nm) < 1;
          return (
            <button
              key={src.nm}
              type="button"
              className="btn mono"
              data-testid={`laser-${Math.round(src.nm)}`}
              style={{
                padding: '3px 8px',
                fontSize: 10.5,
                borderColor: active ? src.hex : 'var(--rule)',
                background: active ? 'rgba(255,255,255,0.09)' : 'var(--bg-elevated)',
              }}
              onClick={() => updateLaser({ wavelengthNm: src.nm })}
            >
              {src.label}
            </button>
          );
        })}
      </div>

      {isDiff ? (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
            <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>Grating N:</span>
            {[100, 300, 600].map((lpm) => (
              <button
                key={lpm}
                type="button"
                className="btn mono"
                data-testid={`grating-${lpm}`}
                style={{
                  padding: '3px 8px',
                  fontSize: 10.5,
                  borderColor: laser.linesPerMm === lpm ? '#3fe4ff' : 'var(--rule)',
                }}
                onClick={() => updateLaser({ linesPerMm: lpm })}
              >
                {lpm} lines/mm
              </button>
            ))}
          </div>

          <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Screen Distance D: {laser.screenDistanceCm} cm</span>
            <input
              type="range"
              min={20}
              max={60}
              step={1}
              data-testid="laser-distance-slider"
              value={laser.screenDistanceCm}
              onChange={(e) => updateLaser({ screenDistanceCm: Number(e.target.value) })}
            />
          </label>

          {/* Diffraction Orders Table */}
          <div style={{ maxHeight: 112, overflowY: 'auto', border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 6 }}>
            <div className="mono" style={{ fontSize: 10, color: '#94a3b8', marginBottom: 4 }}>
              d = {(diffRes.gratingElementMm * 1e3).toFixed(3)} µm · Max order m_max = {diffRes.maxOrder}
            </div>
            <table className="mono" style={{ width: '100%', fontSize: 10.5, borderCollapse: 'collapse' }} data-testid="diffraction-orders-table">
              <thead>
                <tr style={{ color: 'var(--ink-dim)', borderBottom: '1px solid var(--rule-soft)' }}>
                  <th align="left">Order m</th>
                  <th align="right">θ (deg)</th>
                  <th align="right">Spot y_m (cm)</th>
                  <th align="right">Recovered λ (nm)</th>
                </tr>
              </thead>
              <tbody>
                {diffRes.orders
                  .filter((o) => o.orderM >= 0)
                  .map((o) => (
                    <tr key={o.orderM} style={{ opacity: o.onScreen ? 1 : 0.55 }}>
                      <td>m = {o.orderM}</td>
                      <td align="right">{o.angleDeg.toFixed(2)}°</td>
                      <td align="right">
                        {o.screenYCm.toFixed(2)} {o.onScreen ? '' : '(off)'}
                      </td>
                      <td align="right" style={{ color: !o.onScreen ? '#f59e0b' : o.orderM > 0 ? '#22e56b' : '#94a3b8' }}>
                        {!o.onScreen ? 'Missed' : o.orderM > 0 ? o.measuredLambdaNm.toFixed(1) : 'Central Max'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="mono" style={{ fontSize: 10.5, color: '#22e56b' }} data-testid="laser-recovered-lambda">
              m=1 Recovered λ = {(firstOrder?.measuredLambdaNm ?? 0).toFixed(1)} nm (y₁ = {(firstOrder?.screenYCm ?? 0).toFixed(2)} cm)
            </span>
            <button
              type="button"
              className="btn btn-primary mono"
              data-testid="record-laser-btn"
              style={{ padding: '3px 9px', fontSize: 10.5 }}
              onClick={() =>
                recordTrial({
                  psuCh1V: laser.screenDistanceCm,
                  dmmValue: Number((firstOrder?.screenYCm ?? 0).toFixed(2)),
                  dmmUnit: 'cm',
                  wavelengthLabel: `${laser.wavelengthNm}nm · ${laser.linesPerMm} l/mm`,
                })
              }
            >
              Record Screen Spots
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {FIBRE_PRESETS.map((fp) => {
              const active = Math.abs(laser.n1Core - fp.n1) < 0.005;
              return (
                <button
                  key={fp.id}
                  type="button"
                  className="btn mono"
                  data-testid={`fibre-${fp.id}`}
                  style={{
                    padding: '3px 8px',
                    fontSize: 10.5,
                    borderColor: active ? '#3fe4ff' : 'var(--rule)',
                  }}
                  onClick={() => updateLaser({ n1Core: fp.n1, n2Cladding: fp.n2 })}
                >
                  {fp.label}
                </button>
              );
            })}
          </div>

          <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Fibre-to-Screen Distance L: {laser.fibreScreenMm} mm</span>
            <input
              type="range"
              min={10}
              max={60}
              step={1}
              data-testid="fibre-distance-slider"
              value={laser.fibreScreenMm}
              onChange={(e) => updateLaser({ fibreScreenMm: Number(e.target.value) })}
            />
          </label>

          <div
            className="mono"
            style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <div style={{ fontSize: 10.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span>Spot Diameter D = <strong>{fibreRes.spotDiameterMm.toFixed(2)} mm</strong></span>
              <span style={{ color: '#38bdf8' }} data-testid="fibre-na-readout">
                Measured NA = {fibreRes.measuredNA.toFixed(4)} (Theory √(n₁²-n₂²) = {fibreRes.theoreticalNA.toFixed(4)})
              </span>
              <span style={{ color: '#22e56b' }}>Acceptance Angle θ_a = {fibreRes.acceptanceAngleDeg.toFixed(2)}°</span>
            </div>
            <button
              type="button"
              className="btn btn-primary mono"
              data-testid="record-fibre-btn"
              style={{ padding: '4px 9px', fontSize: 10.5 }}
              onClick={() =>
                recordTrial({
                  psuCh1V: laser.fibreScreenMm,
                  dmmValue: Number(fibreRes.spotDiameterMm.toFixed(2)),
                  dmmUnit: 'mm',
                  wavelengthLabel: `NA=${fibreRes.measuredNA.toFixed(3)} · θ=${fibreRes.acceptanceAngleDeg.toFixed(1)}°`,
                })
              }
            >
              Trace Spot on Graph Paper
            </button>
          </div>
        </>
      )}
    </div>
  );
}
