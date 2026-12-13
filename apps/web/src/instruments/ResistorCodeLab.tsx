import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  EIA_BAND_COLORS,
  validate4BandAgainstOhms,
  type FourBandCode,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

export function ResistorCodeLab() {
  const { components, spec } = useLab();
  const resistors = components.filter((c) => c.kind === 'resistor');
  const [targetId, setTargetId] = useState<string>(spec.colorCodeTargetId ?? resistors[0]?.id ?? 'R1');

  const [code, setCode] = useState<FourBandCode>({
    band1: 1,
    band2: 0,
    multiplierPow: 2,
    tolerancePct: 5,
  });

  const target = resistors.find((r) => r.id === targetId) ?? resistors[0];
  const targetOhms = target && target.kind === 'resistor' ? target.resistanceOhms : 1000;
  const check = validate4BandAgainstOhms(code, targetOhms);

  const b1Hex = EIA_BAND_COLORS[code.band1]?.hex ?? '#78350f';
  const b2Hex = EIA_BAND_COLORS[code.band2]?.hex ?? '#111827';
  const multHex = EIA_BAND_COLORS[code.multiplierPow]?.hex ?? '#dc2626';

  return (
    <div
      style={{
        border: '1px solid rgba(63,228,255,0.28)',
        borderRadius: 5,
        background: '#0d1218',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-resistor-decoder"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--trace)' }}>
          EIA 4-BAND COLOR DECODER &amp; SAFETY CHECK
        </span>
        <select
          className="exp-select mono"
          style={{ width: 120, padding: '2px 6px', fontSize: 10.5 }}
          value={target?.id ?? ''}
          data-testid="decoder-target-select"
          onChange={(e) => setTargetId(e.target.value)}
        >
          {resistors.map((r) => (
            <option key={r.id} value={r.id}>
              Inspect {r.id}
            </option>
          ))}
        </select>
      </div>

      {/* Live Axial Resistor Graphic */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <svg viewBox="0 0 180 42" width="170" height="40" style={{ flexShrink: 0 }}>
          <line x1="6" y1="21" x2="36" y2="21" stroke="#cbd5e1" strokeWidth="3" />
          <line x1="144" y1="21" x2="174" y2="21" stroke="#cbd5e1" strokeWidth="3" />
          <rect x="34" y="8" width="112" height="26" rx="7" fill="#d6b585" stroke="#1e293b" strokeWidth="1.5" />
          <rect x="48" y="8" width="11" height="26" fill={b1Hex} />
          <rect x="69" y="8" width="11" height="26" fill={b2Hex} />
          <rect x="90" y="8" width="11" height="26" fill={multHex} />
          <rect x="122" y="8" width="9" height="26" fill="#d4af37" />
        </svg>

        <div className="mono" style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div data-testid="decoder-ohms">
            Decoded: <strong>{check.decodedOhms >= 1000 ? `${check.decodedOhms / 1000} kΩ` : `${check.decodedOhms} Ω`}</strong> ±{code.tolerancePct}%
          </div>
          <div
            data-testid="decoder-status"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              color: check.matched ? '#22e56b' : '#ff7a93',
            }}
          >
            {check.matched ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
            <span>
              {check.matched
                ? `Matches ${target?.id} (${targetOhms} Ω)`
                : `Mismatch vs ${target?.id} (${targetOhms} Ω)`}
            </span>
          </div>
        </div>
      </div>

      {/* Band Selectors */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
        <select
          className="exp-select mono"
          style={{ padding: '3px 6px', fontSize: 10.5 }}
          data-testid="decoder-band1"
          value={code.band1}
          onChange={(e) => setCode({ ...code, band1: Number(e.target.value) })}
        >
          {EIA_BAND_COLORS.slice(1).map((c) => (
            <option key={c.digit} value={c.digit}>
              B1: {c.name} ({c.digit})
            </option>
          ))}
        </select>

        <select
          className="exp-select mono"
          style={{ padding: '3px 6px', fontSize: 10.5 }}
          data-testid="decoder-band2"
          value={code.band2}
          onChange={(e) => setCode({ ...code, band2: Number(e.target.value) })}
        >
          {EIA_BAND_COLORS.map((c) => (
            <option key={c.digit} value={c.digit}>
              B2: {c.name} ({c.digit})
            </option>
          ))}
        </select>

        <select
          className="exp-select mono"
          style={{ padding: '3px 6px', fontSize: 10.5 }}
          data-testid="decoder-mult"
          value={code.multiplierPow}
          onChange={(e) => setCode({ ...code, multiplierPow: Number(e.target.value) })}
        >
          {EIA_BAND_COLORS.slice(0, 7).map((c) => (
            <option key={c.multiplierPow} value={c.multiplierPow}>
              ×10^{c.multiplierPow} ({c.name})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
