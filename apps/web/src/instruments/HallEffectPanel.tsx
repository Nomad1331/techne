import { useMemo, useState } from 'react';
import {
  HALL_SAMPLES,
  regressHallCoefficient,
  solveHallEffect,
  type HallSampleId,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

export function HallEffectPanel() {
  const { hall, updateHall, recordTrial } = useLab();
  const [trialsBySample, setTrialsBySample] = useState<
    Record<HallSampleId, Array<{ ixMa: number; bTesla: number; vhMv: number }>>
  >({ ge_p: [], ge_n: [], inas_n: [] });

  const trials = trialsBySample[hall.sampleId as HallSampleId];

  const res = useMemo(
    () =>
      solveHallEffect({
        sampleId: hall.sampleId as HallSampleId,
        coilCurrentA: hall.coilCurrentA,
        sampleCurrentMa: hall.sampleCurrentMa,
        probeOffsetMm: hall.probeOffsetMm,
      }),
    [hall.sampleId, hall.coilCurrentA, hall.sampleCurrentMa, hall.probeOffsetMm],
  );

  const reg = useMemo(
    () => regressHallCoefficient(trials, res.sample.thicknessMm),
    [trials, res.sample.thicknessMm],
  );

  const hasZeroField = Math.abs(hall.coilCurrentA) < 0.05;

  const handleCapture = () => {
    if (hasZeroField) return;
    const prevList = trialsBySample[hall.sampleId as HallSampleId];
    const deduped = prevList.filter(
      (t) =>
        Math.abs(t.bTesla - res.effectiveFieldTesla) > 0.005 ||
        Math.abs(t.ixMa - hall.sampleCurrentMa) > 0.1,
    );
    const next = [...deduped, { ixMa: hall.sampleCurrentMa, bTesla: res.effectiveFieldTesla, vhMv: res.hallVoltageMv }];
    setTrialsBySample((prev) => ({
      ...prev,
      [hall.sampleId as HallSampleId]: next,
    }));
    recordTrial({
      psuCh1V: Number(res.effectiveFieldGauss.toFixed(0)),
      dmmValue: Number(res.hallVoltageMv.toFixed(3)),
      dmmUnit: 'mV',
      wavelengthLabel: `${res.sample.carrierType} (${hall.coilCurrentA.toFixed(1)}A)`,
    });
  };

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
      data-testid="panel-sensor-hall"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--trace)' }}>
          AP-05 · HALL EFFECT &amp; GAUSSMETER BENCH
        </span>
        <span
          className="mono"
          data-testid="hall-carrier-badge"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: res.hallVoltageMv >= 0 ? '#22e56b' : '#f59e0b',
          }}
        >
          {res.sample.carrierType.toUpperCase()} · Sign {res.dominantCarrierSign}
        </span>
      </div>

      {/* Crystal Material Selector */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {(['ge_p', 'ge_n', 'inas_n'] as HallSampleId[]).map((id) => {
          const spec = HALL_SAMPLES[id];
          const active = hall.sampleId === id;
          return (
            <button
              key={id}
              type="button"
              className="btn mono"
              data-testid={`hall-sample-${id}`}
              style={{
                padding: '3px 8px',
                fontSize: 10.5,
                borderColor: active ? (spec.carrierType === 'p-type' ? '#22e56b' : '#38bdf8') : 'var(--rule)',
              }}
              onClick={() => updateHall({ sampleId: id })}
            >
              {spec.label}
            </button>
          );
        })}
      </div>

      {/* Electromagnet & Probe Controls */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }}>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
          <span>Electromagnet I_coil = <strong>{hall.coilCurrentA.toFixed(1)} A</strong></span>
          <button
            type="button"
            className="btn mono"
            data-testid="hall-polarity-btn"
            style={{ padding: '2px 7px', fontSize: 10, borderColor: hall.coilCurrentA < 0 ? '#f59e0b' : 'var(--rule)' }}
            onClick={() => {
              const flipped = Number((-hall.coilCurrentA).toFixed(1));
              updateHall({ coilCurrentA: Object.is(flipped, -0) ? 0 : flipped });
            }}
          >
            Reverse Magnet Polarity
          </button>
        </div>

        <input
          type="range"
          min={-5.0}
          max={5.0}
          step={0.1}
          data-testid="hall-icoil-slider"
          value={hall.coilCurrentA}
          onChange={(e) => updateHall({ coilCurrentA: Number(e.target.value) })}
        />

        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>Crystal Current I_x: {hall.sampleCurrentMa.toFixed(1)} mA</span>
          <input
            type="range"
            min={1.0}
            max={10.0}
            step={0.5}
            data-testid="hall-ix-slider"
            value={hall.sampleCurrentMa}
            onChange={(e) => updateHall({ sampleCurrentMa: Number(e.target.value) })}
          />
        </label>

        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>Probe Gap Offset: {hall.probeOffsetMm.toFixed(0)} mm</span>
          <input
            type="range"
            min={0}
            max={30}
            step={1}
            data-testid="hall-offset-slider"
            value={hall.probeOffsetMm}
            onChange={(e) => updateHall({ probeOffsetMm: Number(e.target.value) })}
          />
        </label>
      </div>

      {/* Signed Meters + Capture */}
      <div
        className="mono"
        style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <div style={{ fontSize: 10.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Gaussmeter B = <strong>{res.effectiveFieldGauss >= 0 ? '+' : ''}{res.effectiveFieldGauss.toFixed(0)} G</strong> ({res.effectiveFieldTesla.toFixed(4)} T)</span>
          <span
            data-testid="hall-vh-readout"
            style={{ fontSize: 11.5, fontWeight: 700, color: res.hallVoltageMv >= 0 ? '#22e56b' : '#f59e0b' }}
          >
            Hall Voltage V_H = {res.hallVoltageMv >= 0 ? '+' : ''}{res.hallVoltageMv.toFixed(2)} mV
          </span>
        </div>

        <button
          type="button"
          className="btn btn-primary mono"
          data-testid="hall-record-trial"
          disabled={hasZeroField}
          title={hasZeroField ? 'Set non-zero electromagnet current before capturing' : 'Record V_H(B) point'}
          style={{ padding: '4px 9px', fontSize: 10.5 }}
          onClick={handleCapture}
        >
          Capture V_H(B) ({trials.length})
        </button>
      </div>

      {trials.length >= 2 && (
        <div className="mono" style={{ fontSize: 10.5, color: '#22e56b' }} data-testid="hall-regression">
          Recovered R_H = {(reg.recoveredRhM3PerC * 1e3).toFixed(3)} × 10⁻³ m³/C · Carrier n = {reg.carrierDensityM3.toExponential(2)} m⁻³ ({reg.inferredType})
        </div>
      )}
    </div>
  );
}
