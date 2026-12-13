import { useMemo, useState } from 'react';
import {
  generateUltrasonicScope,
  regressUltrasonicSpeed,
  solveUltrasonic,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

export function UltrasonicPanel() {
  const { ultrasonic, updateUltrasonic, recordTrial } = useLab();
  const [trials, setTrials] = useState<Array<{ distanceCm: number; tofUs: number }>>([]);

  const res = useMemo(
    () =>
      solveUltrasonic({
        reflectorCm: ultrasonic.reflectorCm,
        ambientTempC: ultrasonic.ambientTempC,
        carrierKhz: ultrasonic.carrierKhz,
        reflectorAngleDeg: ultrasonic.reflectorAngleDeg,
      }),
    [ultrasonic.reflectorCm, ultrasonic.ambientTempC, ultrasonic.carrierKhz, ultrasonic.reflectorAngleDeg],
  );

  const trace = useMemo(
    () =>
      generateUltrasonicScope(
        {
          reflectorCm: ultrasonic.reflectorCm,
          ambientTempC: ultrasonic.ambientTempC,
          carrierKhz: ultrasonic.carrierKhz,
          reflectorAngleDeg: ultrasonic.reflectorAngleDeg,
        },
        1400,
        12500,
      ),
    [ultrasonic.reflectorCm, ultrasonic.ambientTempC, ultrasonic.carrierKhz, ultrasonic.reflectorAngleDeg],
  );

  const scopePath = useMemo(() => {
    return trace
      .map((pt, idx) => {
        const x = 14 + (pt.timeUs / 12500) * 352;
        const clampedMv = Math.max(-360, Math.min(360, pt.mv));
        const y = 52 - (clampedMv / 360) * 42;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [trace]);

  const reg = useMemo(() => regressUltrasonicSpeed(trials), [trials]);

  const handleCapture = () => {
    if (!res.echoDetected) return;
    const deduped = trials.filter((t) => Math.abs(t.distanceCm - ultrasonic.reflectorCm) > 0.25);
    const next = [...deduped, { distanceCm: ultrasonic.reflectorCm, tofUs: res.tofUs }];
    setTrials(next);
    recordTrial({
      psuCh1V: Number(res.tofUs.toFixed(1)),
      dmmValue: Number((2 * ultrasonic.reflectorCm).toFixed(1)),
      dmmUnit: 'cm',
      wavelengthLabel: `d=${ultrasonic.reflectorCm.toFixed(1)}cm · ${ultrasonic.ambientTempC}°C`,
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
      data-testid="panel-sensor-ultrasonic"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--trace)' }}>
          AP-06 · ULTRASONIC TOF ECHO SCOPE
        </span>
        <span
          className="mono"
          data-testid="ultra-echo-badge"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: res.echoDetected ? '#22e56b' : '#f87171',
          }}
        >
          {res.blindZoneWarning ? 'NEAR-FIELD BLIND ZONE' : res.echoDetected ? 'RX ECHO LOCKED' : 'SPECULAR ECHO LOST'}
        </span>
      </div>

      {/* Live 40kHz Echo Oscilloscope SVG */}
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#05080d', padding: 5 }}>
        <svg width="100%" height="106" viewBox="0 0 380 106" data-testid="ultra-scope-svg">
          <rect x={0} y={0} width={380} height={106} fill="#06090e" />
          <line x1={14} y1={52} x2={366} y2={52} stroke="#1e293b" strokeWidth={1} />
          <line
            x1={Math.min(366, 14 + (res.tofUs / 12500) * 352)}
            y1={8}
            x2={Math.min(366, 14 + (res.tofUs / 12500) * 352)}
            y2={92}
            stroke="rgba(34,229,107,0.35)"
            strokeDasharray="3 3"
          />
          <path d={scopePath} fill="none" stroke={res.echoDetected ? '#3fe4ff' : '#f97316'} strokeWidth={1.3} />
          <text x={18} y={16} fill="#94a3b8" fontSize={8} fontFamily="IBM Plex Mono, monospace">TX Burst</text>
          <text x={360} y={16} textAnchor="end" fill={res.echoDetected ? '#22e56b' : '#f87171'} fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
            TOF={res.tofUs.toFixed(0)} μs · λ={res.wavelengthMm.toFixed(2)} mm
          </text>
          <text x={190} y={102} textAnchor="middle" fill="#64748b" fontSize={7.5} fontFamily="IBM Plex Mono, monospace">
            0 μs ──────────────────── Time Base (0 .. 12.5 ms) ──────────────────── 12,500 μs
          </text>
        </svg>
      </div>

      {/* Trolley Distance, Ambient Air Temp & Reflector Alignment */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }}>
        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>Reflector Trolley: <strong>{ultrasonic.reflectorCm.toFixed(1)} cm</strong></span>
          <input
            type="range"
            min={2}
            max={200}
            step={1}
            data-testid="ultra-dist-slider"
            value={ultrasonic.reflectorCm}
            onChange={(e) => updateUltrasonic({ reflectorCm: Number(e.target.value) })}
          />
        </label>

        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>Air Temp: {ultrasonic.ambientTempC.toFixed(0)} °C (c={res.speedOfSoundMs.toFixed(1)} m/s)</span>
          <input
            type="range"
            min={0}
            max={50}
            step={1}
            data-testid="ultra-temp-slider"
            value={ultrasonic.ambientTempC}
            onChange={(e) => updateUltrasonic({ ambientTempC: Number(e.target.value) })}
          />
        </label>

        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>Reflector Tilt: {ultrasonic.reflectorAngleDeg}° (Echo {(res.echoAmplitude * 100).toFixed(0)}%)</span>
          <input
            type="range"
            min={0}
            max={45}
            step={1}
            data-testid="ultra-angle-slider"
            value={ultrasonic.reflectorAngleDeg}
            onChange={(e) => updateUltrasonic({ reflectorAngleDeg: Number(e.target.value) })}
          />
        </label>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }} data-testid="ultra-tof-readout">
            TOF = {res.tofUs.toFixed(1)} μs · Dist = {res.measuredDistanceCm.toFixed(1)} cm
          </span>
          <button
            type="button"
            className="btn btn-primary mono"
            data-testid="ultra-record-trial"
            disabled={!res.echoDetected}
            style={{ padding: '3px 9px', fontSize: 10.5 }}
            onClick={handleCapture}
          >
            Capture Echo ({trials.length})
          </button>
        </div>
      </div>

      {trials.length >= 2 && (
        <div className="mono" style={{ fontSize: 10.5, color: '#22e56b' }} data-testid="ultra-regression">
          Recovered Speed of Sound c = {reg.recoveredSpeedMs.toFixed(2)} m/s (True {res.speedOfSoundMs.toFixed(2)} m/s · R² = {reg.rSquared.toFixed(5)})
        </div>
      )}
    </div>
  );
}
