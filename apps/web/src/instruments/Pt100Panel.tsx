import { useMemo, useState } from 'react';
import {
  regressPt100Alpha,
  solvePt100,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

export function Pt100Panel() {
  const { pt100, updatePt100, recordTrial } = useLab();
  const [trials, setTrials] = useState<Array<{ tempC: number; resistanceOhms: number }>>([]);

  const res = useMemo(
    () =>
      solvePt100({
        bathTempC: pt100.bathTempC,
        twoWireLeadOhms: pt100.twoWireFault ? 1.5 : 0,
        bridgeBalanceOhms: pt100.bridgeBalanceOhms,
      }),
    [pt100.bathTempC, pt100.twoWireFault, pt100.bridgeBalanceOhms],
  );

  const reg = useMemo(() => regressPt100Alpha(trials), [trials]);

  const handleCapture = () => {
    const r = Number(res.measuredResistanceOhms.toFixed(3));
    const next = [...trials.filter((t) => Math.abs(t.tempC - pt100.bathTempC) > 0.5), { tempC: pt100.bathTempC, resistanceOhms: r }]
      .sort((a, b) => a.tempC - b.tempC);
    setTrials(next);
    recordTrial({
      psuCh1V: Number(pt100.bathTempC.toFixed(1)),
      dmmValue: r,
      dmmUnit: 'Ω',
      wavelengthLabel: pt100.twoWireFault ? '2-Wire Lead' : '3-Wire Comp',
    });
  };

  return (
    <div
      style={{
        border: '1px solid rgba(245, 158, 11, 0.35)',
        borderRadius: 5,
        background: '#0d131a',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-sensor-pt100"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: '#fbbf24' }}>
          AP-02 · PT100 OIL BATH &amp; WHEATSTONE BRIDGE
        </span>
        <span
          className="mono"
          data-testid="pt100-bridge-badge"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: res.isBridgeBalanced ? '#22e56b' : '#38bdf8',
          }}
        >
          {res.isBridgeBalanced ? 'BRIDGE NULL BALANCED' : `ΔV = ${res.bridgeVoltageMv.toFixed(2)} mV`}
        </span>
      </div>

      {/* Heater Bath & Stirrer Controls */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }}>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
          <span>Oil Bath Temp T = <strong>{pt100.bathTempC.toFixed(1)} °C</strong></span>
          <span style={{ color: '#22e56b' }} data-testid="pt100-r-readout">
            IEC R = {res.trueResistanceOhms.toFixed(3)} Ω · Meas = {res.measuredResistanceOhms.toFixed(3)} Ω
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={150}
          step={1}
          data-testid="pt100-temp-slider"
          value={pt100.bathTempC}
          onChange={(e) => updatePt100({ bathTempC: Number(e.target.value) })}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className="btn mono"
            data-testid="pt100-stirrer-btn"
            style={{
              padding: '3px 8px',
              fontSize: 10.5,
              borderColor: pt100.stirrerOn ? '#22e56b' : 'var(--rule)',
            }}
            onClick={() => updatePt100({ stirrerOn: !pt100.stirrerOn })}
          >
            Stirrer: {pt100.stirrerOn ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            className="btn mono"
            data-testid="pt100-wire-toggle"
            style={{
              padding: '3px 8px',
              fontSize: 10.5,
              borderColor: pt100.twoWireFault ? '#ef4444' : '#38bdf8',
              color: pt100.twoWireFault ? '#fca5a5' : 'var(--ink)',
            }}
            onClick={() => updatePt100({ twoWireFault: !pt100.twoWireFault })}
          >
            {pt100.twoWireFault ? '2-Wire Lead (+1.5Ω Error)' : '3-Wire Lead Compensated'}
          </button>
        </div>
      </div>

      {/* Wheatstone Nulling Dial */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }}>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
          <span>Wheatstone R_bal = <strong>{pt100.bridgeBalanceOhms.toFixed(2)} Ω</strong></span>
          <span style={{ color: pt100.twoWireFault ? '#fca5a5' : '#94a3b8' }} data-testid="pt100-recovered-t">
            CVD Recovered T = {res.recoveredTempC.toFixed(2)} °C
          </span>
        </div>

        <input
          type="range"
          min={98}
          max={162}
          step={0.05}
          data-testid="pt100-rbal-slider"
          value={pt100.bridgeBalanceOhms}
          onChange={(e) => updatePt100({ bridgeBalanceOhms: Number(e.target.value) })}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            className="btn mono"
            data-testid="pt100-auto-null-btn"
            style={{ padding: '2px 8px', fontSize: 10 }}
            onClick={() => updatePt100({ bridgeBalanceOhms: Number(res.measuredResistanceOhms.toFixed(2)) })}
          >
            Null Galvanometer (R_bal = R_meas)
          </button>

          <button
            type="button"
            className="btn btn-primary mono"
            data-testid="pt100-record-trial"
            style={{ padding: '3px 9px', fontSize: 10.5 }}
            onClick={handleCapture}
          >
            Log Calibration Point ({trials.length})
          </button>
        </div>
      </div>

      <div className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }} data-testid="pt100-regression">
        Trials: {trials.map((t) => `${t.tempC}°C->${t.resistanceOhms.toFixed(2)}Ω`).join(', ') || 'Log >= 2 bath temperatures'}
        {trials.length >= 2 && (
          <div style={{ color: '#22e56b', marginTop: 3 }}>
            R₀ = {reg.r0RecoveredOhms.toFixed(2)} Ω · α = {reg.alphaPerC.toFixed(5)} /°C · R² = {reg.rSquared.toFixed(5)}
          </div>
        )}
      </div>
    </div>
  );
}
