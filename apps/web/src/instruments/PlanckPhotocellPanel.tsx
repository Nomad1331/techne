import { useMemo, useState } from 'react';
import {
  PLANCK_TRUE_J_S,
  SPEED_OF_LIGHT_M_S,
  regressPlanckFromStopping,
  solvePlanckPhotocell,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

const PLANCK_FILTERS = [
  { nm: 405, label: '405 nm Violet', hex: '#8b5cf6' },
  { nm: 470, label: '470 nm Blue', hex: '#3b82f6' },
  { nm: 525, label: '525 nm Green', hex: '#22c55e' },
  { nm: 590, label: '590 nm Yellow', hex: '#eab308' },
  { nm: 635, label: '635 nm Red', hex: '#ef4444' },
  { nm: 850, label: '850 nm IR (Sub-Threshold)', hex: '#991b1b' },
];

export function PlanckPhotocellPanel() {
  const { planck, updatePlanck, recordTrial } = useLab();
  const [trials, setTrials] = useState<Array<{ wavelengthNm: number; stoppingVoltsV: number }>>([]);

  const res = useMemo(
    () =>
      solvePlanckPhotocell({
        wavelengthNm: planck.wavelengthNm,
        retardingVoltsV: planck.retardingVoltsV,
        intensityMwCm2: planck.intensityMwCm2,
      }),
    [planck.wavelengthNm, planck.retardingVoltsV, planck.intensityMwCm2],
  );

  const regression = useMemo(() => regressPlanckFromStopping(trials), [trials]);

  const handleCaptureTrial = () => {
    if (!res.aboveThreshold) return;
    const nextTrials = [
      ...trials.filter((t) => t.wavelengthNm !== planck.wavelengthNm),
      { wavelengthNm: planck.wavelengthNm, stoppingVoltsV: Number(planck.retardingVoltsV.toFixed(3)) },
    ];
    setTrials(nextTrials);
    const freq1e14 = SPEED_OF_LIGHT_M_S / (planck.wavelengthNm * 1e-9) / 1e14;
    recordTrial({
      psuCh1V: Number(freq1e14.toFixed(2)),
      dmmValue: Number(planck.retardingVoltsV.toFixed(3)),
      dmmUnit: 'V',
      wavelengthLabel: `${planck.wavelengthNm}nm`,
    });
  };

  return (
    <div
      style={{
        border: '1px solid rgba(168, 85, 247, 0.35)',
        borderRadius: 5,
        background: '#0d131a',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-optics-planck"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: '#c084fc' }}>
          AP-09 · PLANCK&apos;S CONSTANT VACUUM PHOTOCELL
        </span>
        <span
          className="mono"
          data-testid="planck-null-badge"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: !res.aboveThreshold
              ? '#f87171'
              : res.isNullPoint
                ? '#22e56b'
                : '#38bdf8',
          }}
        >
          {!res.aboveThreshold
            ? 'BELOW THRESHOLD (hν < φ₀)'
            : res.isNullPoint
              ? `NULL POINT (${res.photocurrentUa.toFixed(2)} μA)`
              : res.photocurrentUa === 0
                ? 'OVERSHOT V_s (DIAL DOWN)'
                : `I_ph = ${res.photocurrentUa.toFixed(2)} μA`}
        </span>
      </div>

      {/* Swappable Monochromatic Filter Wheel */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {PLANCK_FILTERS.map((f) => {
          const active = planck.wavelengthNm === f.nm;
          return (
            <button
              key={f.nm}
              type="button"
              className="btn mono"
              data-testid={`planck-filter-${f.nm}`}
              style={{
                padding: '3px 7px',
                fontSize: 10.5,
                borderColor: active ? f.hex : 'var(--rule)',
                background: active ? 'rgba(255,255,255,0.09)' : 'var(--bg-elevated)',
              }}
              onClick={() => updatePlanck({ wavelengthNm: f.nm })}
            >
              {f.nm}nm
            </button>
          );
        })}
      </div>

      {/* Retarding Potential Knob + Fine Nudge */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }}>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
          <span>Retarding Potential V_stop = <strong>{planck.retardingVoltsV.toFixed(2)} V</strong></span>
          <span style={{ color: '#cbd5e1' }} data-testid="planck-current-readout">
            Photon hν = {res.photonEnergyEv.toFixed(2)} eV · I_ph = {res.photocurrentUa.toFixed(2)} μA
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={2.0}
          step={0.01}
          data-testid="planck-vstop-slider"
          value={planck.retardingVoltsV}
          onChange={(e) => updatePlanck({ retardingVoltsV: Number(e.target.value) })}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="btn mono"
              data-testid="planck-vstop-dec"
              style={{ padding: '2px 7px', fontSize: 10 }}
              onClick={() =>
                updatePlanck({ retardingVoltsV: Math.max(0, Number((planck.retardingVoltsV - 0.01).toFixed(2))) })
              }
            >
              -0.01 V
            </button>
            <button
              type="button"
              className="btn mono"
              data-testid="planck-vstop-inc"
              style={{ padding: '2px 7px', fontSize: 10 }}
              onClick={() =>
                updatePlanck({ retardingVoltsV: Math.min(2.0, Number((planck.retardingVoltsV + 0.01).toFixed(2))) })
              }
            >
              +0.01 V
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary mono"
            data-testid="planck-record-trial"
            disabled={!res.isNullPoint}
            title={
              !res.aboveThreshold
                ? 'Photon energy below work function'
                : !res.isNullPoint
                  ? 'Dial V_stop right onto exact 0.00 uA NULL crossing'
                  : 'Record V_s'
            }
            style={{ padding: '3px 9px', fontSize: 10.5 }}
            onClick={handleCaptureTrial}
          >
            Capture V_s(λ) ({trials.length})
          </button>
        </div>
      </div>

      {/* Regression Planck Constant h Output */}
      <div className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }} data-testid="planck-regression">
        Trials captured: {trials.map((t) => `${t.wavelengthNm}nm->${t.stoppingVoltsV.toFixed(2)}V`).join(', ') || 'Dial V_stop until 0.00 μA across >= 2 wavelengths'}
        {trials.length >= 2 && (
          <div style={{ color: '#22e56b', marginTop: 3 }}>
            Measured h = {(regression.planckMeasuredJS * 1e34).toFixed(3)} × 10⁻³⁴ J·s · φ₀ = {regression.workFunctionEv.toFixed(2)} eV (Error {regression.percentError.toFixed(2)}%, True {(PLANCK_TRUE_J_S * 1e34).toFixed(3)})
          </div>
        )}
      </div>
    </div>
  );
}
