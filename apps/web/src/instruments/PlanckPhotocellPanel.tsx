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

const MULT_RANGES: Array<1 | 0.1 | 0.01 | 0.001> = [1, 0.1, 0.01, 0.001];

export function PlanckPhotocellPanel() {
  const { planck, updatePlanck, recordTrial } = useLab();
  const [trials, setTrials] = useState<Array<{ wavelengthNm: number; stoppingVoltsV: number }>>([]);

  const res = useMemo(
    () =>
      solvePlanckPhotocell({
        wavelengthNm: planck.wavelengthNm,
        retardingVoltsV: planck.retardingVoltsV,
        intensityMwCm2: planck.intensityMwCm2,
        powerOn: planck.powerOn,
        voltageDirection: planck.voltageDirection,
        lampIntensityPct: planck.lampIntensityPct,
        distanceCm: planck.distanceCm,
        filterInstalled: planck.filterInstalled,
        currentMultiplier: planck.currentMultiplier,
      }),
    [planck],
  );

  const regression = useMemo(() => regressPlanckFromStopping(trials), [trials]);

  const handleCaptureTrial = () => {
    if (!res.isNullPoint) return;
    const nextTrials = [
      ...trials.filter((t) => t.wavelengthNm !== planck.wavelengthNm),
      { wavelengthNm: planck.wavelengthNm, stoppingVoltsV: Number(planck.retardingVoltsV.toFixed(3)) },
    ];
    setTrials(nextTrials);
    const freq1e14 = SPEED_OF_LIGHT_M_S / (planck.wavelengthNm * 1e-9) / 1e14;
    recordTrial({
      psuCh1V: Number(freq1e14.toFixed(2)),
      dmmValue: Number(planck.retardingVoltsV.toFixed(2)),
      dmmUnit: 'V',
      wavelengthLabel: `${planck.wavelengthNm}nm`,
    });
  };

  const meterMainTxt = !planck.powerOn
    ? '----'
    : planck.displayMode === 'VOLTAGE'
      ? `${planck.voltageDirection === 'reverse' ? '-' : '+'}${planck.retardingVoltsV.toFixed(2)} V`
      : res.displayOverflow
        ? '1   (OVERFLOW)'
        : `${res.displayString} (×${planck.currentMultiplier} μA)`;

  return (
    <div
      style={{
        border: '1px solid rgba(217, 214, 198, 0.35)',
        borderRadius: 5,
        background: '#0d131a',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 7,
      }}
      data-testid="panel-optics-planck"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: '#fde68a' }}>
          AP-09 · PLANCK&apos;S CONSTANT MEASURING INSTRUMENT
        </span>
        <span
          className="mono"
          data-testid="planck-null-badge"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: !planck.powerOn
              ? '#94a3b8'
              : !planck.filterInstalled
                ? '#f59e0b'
                : planck.voltageDirection === 'forward'
                  ? '#f59e0b'
                  : !res.aboveThreshold
                    ? '#f87171'
                    : res.isNullPoint
                      ? '#22e56b'
                      : res.photocurrentUa === 0
                        ? '#f59e0b'
                        : '#38bdf8',
          }}
        >
          {!planck.powerOn
            ? 'MAINS POWER OFF'
            : !planck.filterInstalled
              ? 'NO FILTER CAP (BROADBAND)'
              : planck.voltageDirection === 'forward'
                ? `FORWARD (+) I=${res.photocurrentUa.toFixed(3)} μA`
                : !res.aboveThreshold
                  ? 'BELOW THRESHOLD (hν < φ₀)'
                  : res.isNullPoint
                    ? `NULL POINT (${res.photocurrentUa.toFixed(3)} μA)`
                    : res.photocurrentUa === 0
                      ? 'OVERSHOT V_s (DIAL DOWN)'
                      : `I_ph = ${res.photocurrentUa.toFixed(3)} μA`}
        </span>
      </div>

      {/* 7-Segment LED Panel Mirror + Front Panel Switches */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto',
          gap: 8,
          alignItems: 'center',
          border: '1px solid #2b2626',
          borderRadius: 4,
          background: '#140808',
          padding: '6px 9px',
        }}
      >
        <div className="mono" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 9.5, color: '#fca5a5' }}>
            7-SEG LED [{planck.displayMode === 'CURRENT' ? 'CURRENT uA' : 'VOLTAGE V'}]
          </span>
          <span
            data-testid="planck-7seg-readout"
            style={{ fontSize: 17, fontWeight: 700, letterSpacing: 1, color: planck.powerOn ? '#ff3b1f' : '#451a1a' }}
          >
            {meterMainTxt}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn mono"
            data-testid="planck-power-btn"
            style={{
              padding: '3px 8px',
              fontSize: 10,
              borderColor: planck.powerOn ? '#dc2626' : '#475569',
              background: planck.powerOn ? 'rgba(220,38,38,0.2)' : '#0f172a',
            }}
            onClick={() => updatePlanck({ powerOn: !planck.powerOn })}
          >
            Power {planck.powerOn ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            className="btn mono"
            data-testid="planck-display-btn"
            style={{ padding: '3px 8px', fontSize: 10, borderColor: '#38bdf8' }}
            onClick={() =>
              updatePlanck({ displayMode: planck.displayMode === 'CURRENT' ? 'VOLTAGE' : 'CURRENT' })
            }
          >
            Display: {planck.displayMode === 'CURRENT' ? 'μA' : 'V'}
          </button>

          <button
            type="button"
            className="btn mono"
            data-testid="planck-polarity-btn"
            style={{
              padding: '3px 8px',
              fontSize: 10,
              borderColor: planck.voltageDirection === 'reverse' ? '#22e56b' : '#f59e0b',
            }}
            onClick={() =>
              updatePlanck({
                voltageDirection: planck.voltageDirection === 'reverse' ? 'forward' : 'reverse',
              })
            }
          >
            Polarity: {planck.voltageDirection === 'reverse' ? '(-) Retarding' : '(+) Forward'}
          </button>
        </div>
      </div>

      {/* Current Multiplier Rotary Switch Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>Current Multiplier:</span>
        {MULT_RANGES.map((m) => (
          <button
            key={m}
            type="button"
            className="btn mono"
            data-testid={`planck-mult-${m}`}
            style={{
              padding: '2px 7px',
              fontSize: 10.5,
              borderColor: planck.currentMultiplier === m ? '#f59e0b' : 'var(--rule)',
              background: planck.currentMultiplier === m ? 'rgba(245,158,11,0.14)' : 'var(--bg-elevated)',
            }}
            onClick={() => updatePlanck({ currentMultiplier: m })}
          >
            ×{m}
          </button>
        ))}
      </div>

      {/* Drawtube Filter Lens Caps */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>Drawtube Cap:</span>
        {PLANCK_FILTERS.map((f) => {
          const active = planck.filterInstalled && planck.wavelengthNm === f.nm;
          return (
            <button
              key={f.nm}
              type="button"
              className="btn mono"
              data-testid={`planck-filter-${f.nm}`}
              style={{
                padding: '3px 7px',
                fontSize: 10,
                borderColor: active ? f.hex : 'var(--rule)',
                background: active ? 'rgba(255,255,255,0.09)' : 'var(--bg-elevated)',
              }}
              onClick={() => updatePlanck({ filterInstalled: true, wavelengthNm: f.nm })}
            >
              {f.nm}nm
            </button>
          );
        })}
        <button
          type="button"
          className="btn mono"
          data-testid="planck-filter-remove"
          style={{
            padding: '3px 7px',
            fontSize: 10,
            borderColor: !planck.filterInstalled ? '#f59e0b' : 'var(--rule)',
          }}
          onClick={() => updatePlanck({ filterInstalled: false })}
        >
          Remove Cap
        </button>
      </div>

      {/* Lamp Intensity & Optical Track Position */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
          Light Intensity: {planck.lampIntensityPct}%
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            data-testid="planck-intensity-slider"
            value={planck.lampIntensityPct}
            onChange={(e) => updatePlanck({ lampIntensityPct: Number(e.target.value) })}
          />
        </label>
        <label className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
          Lamp Distance d: {planck.distanceCm} cm
          <input
            type="range"
            min={20}
            max={40}
            step={1}
            data-testid="planck-distance-slider"
            value={planck.distanceCm}
            onChange={(e) => updatePlanck({ distanceCm: Number(e.target.value) })}
          />
        </label>
      </div>

      {/* Voltage Adjustor Dial + Trim + Capture */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 7 }}>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
          <span>
            Voltage Adjustor = <strong>{planck.voltageDirection === 'reverse' ? '-' : '+'}{planck.retardingVoltsV.toFixed(2)} V</strong>
          </span>
          <span style={{ color: '#cbd5e1' }} data-testid="planck-current-readout">
            hν = {res.photonEnergyEv.toFixed(2)} eV · I_true = {res.photocurrentUa.toFixed(4)} μA
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={2.5}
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
                updatePlanck({ retardingVoltsV: Math.min(2.5, Number((planck.retardingVoltsV + 0.01).toFixed(2))) })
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
              !planck.powerOn
                ? 'Turn power switch ON'
                : !planck.filterInstalled
                  ? 'Install a monochromatic filter cap onto drawtube'
                  : planck.voltageDirection !== 'reverse'
                    ? 'Switch Voltage Direction to (-) Retarding'
                    : !res.aboveThreshold
                      ? 'Below Cs-Sb work function'
                      : !res.isNullPoint
                        ? 'Dial Voltage Adjustor to exact NULL point'
                        : 'Capture V_s(λ)'
            }
            style={{ padding: '3px 9px', fontSize: 10.5 }}
            onClick={handleCaptureTrial}
          >
            Capture V_s(λ) ({trials.length})
          </button>
        </div>
      </div>

      {/* Linear Planck Constant h Regression Output */}
      <div className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }} data-testid="planck-regression">
        Trials: {trials.map((t) => `${t.wavelengthNm}nm->${t.stoppingVoltsV.toFixed(2)}V`).join(', ') || 'Select (-) Retarding, mount filter, null on ×0.001 range across >= 2 λ'}
        {trials.length >= 2 && (
          <div style={{ color: '#22e56b', marginTop: 3 }}>
            Measured h = {(regression.planckMeasuredJS * 1e34).toFixed(3)} × 10⁻³⁴ J·s · φ₀ = {regression.workFunctionEv.toFixed(2)} eV (Error {regression.percentError.toFixed(2)}%, True {(PLANCK_TRUE_J_S * 1e34).toFixed(3)})
          </div>
        )}
      </div>
    </div>
  );
}
