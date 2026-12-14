import { Zap } from 'lucide-react';
import { useLab } from '../store/labStore.js';

const PHASE_ROWS: Array<{ idx: 0 | 1 | 2; phase: 'R' | 'Y' | 'B'; color: string; bg: string }> = [
  { idx: 0, phase: 'R', color: '#ef4444', bg: 'rgba(239,68,68,0.16)' },
  { idx: 1, phase: 'Y', color: '#eab308', bg: 'rgba(234,179,8,0.16)' },
  { idx: 2, phase: 'B', color: '#3b82f6', bg: 'rgba(59,130,246,0.16)' },
];

export function ThreePhaseBenchPanel() {
  const { threePhase, updateThreePhase, setThreePhaseConnection, solvedThreePhase } = useLab();

  const toggleLine = (line: 'R' | 'Y' | 'B' | 'N') => {
    if (line === 'N') {
      const nextConnected = !(threePhase.neutralConnected && !threePhase.openLines.N);
      updateThreePhase({
        neutralConnected: nextConnected,
        openLines: { ...threePhase.openLines, N: !nextConnected },
      });
      return;
    }
    updateThreePhase({
      openLines: {
        ...threePhase.openLines,
        [line]: !threePhase.openLines[line],
      },
    });
  };

  const setPhaseSteps = (idx: 0 | 1 | 2, step: number) => {
    const next: [number, number, number] = [...threePhase.loadSteps] as [number, number, number];
    next[idx] = next[idx] === step ? step - 1 : step;
    updateThreePhase({ loadSteps: next });
  };

  const setBalancedSteps = (count: number) => {
    updateThreePhase({ loadSteps: [count, count, count] });
  };

  const res = solvedThreePhase;
  const vRatio = res?.lineToPhaseVoltageRatio ?? 0;
  const iRatio = res?.lineToPhaseCurrentRatio ?? 0;

  return (
    <div
      style={{
        border: '1px solid rgba(245, 158, 11, 0.35)',
        borderRadius: 5,
        background: '#0d1016',
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-three-phase"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: '#fbbf24' }}>
          <Zap size={14} />
          <span>CRESTA VARIAC + ME 3-PHASE LOAD BANK</span>
        </div>

        <div className="seg-group">
          <button
            type="button"
            className={`seg-btn mono ${threePhase.connection === 'STAR' ? 'active' : ''}`}
            data-testid="3p-mode-star"
            onClick={() => setThreePhaseConnection('STAR')}
          >
            Star (Y)
          </button>
          <button
            type="button"
            className={`seg-btn mono ${threePhase.connection === 'DELTA' ? 'active' : ''}`}
            data-testid="3p-mode-delta"
            onClick={() => setThreePhaseConnection('DELTA')}
          >
            Delta (Δ)
          </button>
        </div>
      </div>

      {/* Plain-English Workflow Tip */}
      <div
        className="mono"
        style={{
          fontSize: 9.8,
          color: '#cbd5e1',
          background: 'rgba(245,158,11,0.08)',
          border: '1px solid rgba(245,158,11,0.2)',
          borderRadius: 4,
          padding: '4px 7px',
        }}
      >
        How to use: 1) Choose Star (Y) or Delta (Δ) link · 2) Toggle yellow/red cam lamp switches per R/Y/B phase · 3) Set Variac V_L · 4) Compare Line vs Phase √3 ratios.
      </div>

      {/* Live Ratios & Neutral */}
      <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, fontSize: 10.5 }}>
        <div style={{ background: '#111620', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>V_L / V_ph</div>
          <div style={{ color: '#22e56b', fontWeight: 700 }} data-testid="3p-ratio-v">
            {vRatio.toFixed(3)}
          </div>
        </div>
        <div style={{ background: '#111620', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>I_L / I_ph</div>
          <div style={{ color: '#38bdf8', fontWeight: 700 }} data-testid="3p-ratio-i">
            {iRatio.toFixed(3)}
          </div>
        </div>
        <div style={{ background: '#111620', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>I_R Line</div>
          <div style={{ color: '#f87171', fontWeight: 700 }} data-testid="3p-ir-a">
            {(res?.iLineRA.mag ?? 0).toFixed(2)} A
          </div>
        </div>
        <div style={{ background: '#111620', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>I_N Neutral</div>
          <div style={{ color: (res?.iNeutralA.mag ?? 0) > 0.1 ? '#fbbf24' : 'var(--ink)', fontWeight: 700 }} data-testid="3p-in-a">
            {(res?.iNeutralA.mag ?? 0).toFixed(2)} A
          </div>
        </div>
      </div>

      {/* Phase Voltages, Line Currents & Two-Wattmeter Telemetry */}
      <div className="mono" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 10, color: 'var(--ink-dim)' }}>
        <div style={{ background: '#0a0d13', padding: '5px 8px', borderRadius: 4 }}>
          {threePhase.connection === 'STAR' ? (
            <>
              V_RY={(res?.vLineRyV ?? 0).toFixed(1)}V · V_RN={(res?.vPhaseRnV ?? 0).toFixed(1)}V<br />
              V_YN={(res?.vPhaseYnV ?? 0).toFixed(1)}V · V_BN={(res?.vPhaseBnV ?? 0).toFixed(1)}V
            </>
          ) : (
            <>
              V_RY={(res?.vLineRyV ?? 0).toFixed(1)}V · V_YB={(res?.vLineYbV ?? 0).toFixed(1)}V<br />
              V_ph1={(res?.vPhaseRnV ?? 0).toFixed(1)}V · V_BR={(res?.vLineBrV ?? 0).toFixed(1)}V
            </>
          )}
        </div>
        <div style={{ background: '#0a0d13', padding: '5px 8px', borderRadius: 4 }} data-testid="3p-watt-sum">
          I_Y={(res?.iLineYA.mag ?? 0).toFixed(2)}A · I_B={(res?.iLineBA.mag ?? 0).toFixed(2)}A<br />
          W1+W2 = {((res?.wattmeter1W ?? 0) + (res?.wattmeter2W ?? 0)).toFixed(0)}W (P={(res?.totalActivePowerW ?? 0).toFixed(0)}W)
        </div>
      </div>

      {/* ME Load Bank 3x6 Rotary Cam Lamp Switches (synced with 3D deck) */}
      <div
        style={{
          background: '#11161f',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 4,
          padding: '6px 8px',
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <span className="mono" style={{ fontSize: 10, color: '#fde047', fontWeight: 600 }}>
            LOAD BANK CAM SWITCHES (STEPS PER PHASE)
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="btn mono"
              data-testid="3p-probe-toggle"
              style={{ padding: '1px 6px', fontSize: 9.5, color: '#38bdf8', borderColor: 'rgba(56,189,248,0.4)' }}
              onClick={() =>
                updateThreePhase({
                  meterProbeMode: threePhase.meterProbeMode === 'LINE' ? 'PHASE' : 'LINE',
                })
              }
            >
              Bench Meters: {threePhase.meterProbeMode}
            </button>
            <button
              type="button"
              className="btn mono"
              style={{ padding: '1px 6px', fontSize: 9.5 }}
              onClick={() => setBalancedSteps(threePhase.loadSteps[0] >= 6 ? 1 : threePhase.loadSteps[0] + 1)}
            >
              Balance Step ({threePhase.loadSteps[0]}/6)
            </button>
          </div>
        </div>

        {PHASE_ROWS.map(({ idx, phase, color, bg }) => (
          <div key={phase} className="mono" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10 }}>
            <span style={{ width: 16, fontWeight: 700, color }}>{phase}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4, flex: 1 }}>
              {[1, 2, 3, 4, 5, 6].map((step) => {
                const on = threePhase.loadSteps[idx] >= step;
                return (
                  <button
                    key={step}
                    type="button"
                    data-testid={`3p-cam-${phase}-${step}`}
                    onClick={() => setPhaseSteps(idx, step)}
                    style={{
                      padding: '2px 0',
                      fontSize: 9.5,
                      fontFamily: 'var(--mono)',
                      borderRadius: 3,
                      border: `1px solid ${on ? '#facc15' : 'rgba(255,255,255,0.12)'}`,
                      background: on ? bg : '#0b0f16',
                      color: on ? '#fef08a' : 'var(--ink-mute)',
                      cursor: 'pointer',
                    }}
                  >
                    S{step}
                  </button>
                );
              })}
            </div>
            <span style={{ width: 42, textAlign: 'right', color: 'var(--ink-dim)', fontSize: 9.5 }}>
              {threePhase.loadSteps[idx] === 0
                ? 'OPEN'
                : `${(((threePhase.rOhms * 3) / threePhase.loadSteps[idx]) * (idx === 0 ? threePhase.unbalanceFactorR : 1)).toFixed(0)}Ω`}
            </span>
          </div>
        ))}
      </div>

      {/* Interactive Supply MCB Breakers & Neutral Switch */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
        {(['R', 'Y', 'B', ...(threePhase.connection === 'STAR' ? (['N'] as const) : ([] as const))] as const).map((line) => {
          const isOpen = threePhase.openLines[line] || (line === 'N' && !threePhase.neutralConnected);
          const color =
            line === 'R' ? '#ef4444' : line === 'Y' ? '#eab308' : line === 'B' ? '#3b82f6' : '#94a3b8';
          return (
            <button
              key={line}
              type="button"
              className="btn mono"
              data-testid={`3p-breaker-${line}`}
              style={{
                padding: '3px 7px',
                fontSize: 10.5,
                borderColor: isOpen ? 'rgba(255,56,92,0.65)' : color,
                color: isOpen ? '#ff7a93' : color,
              }}
              onClick={() => toggleLine(line)}
            >
              {line} {isOpen ? 'OPEN' : 'ON'}
            </button>
          );
        })}

        {threePhase.connection === 'STAR' && (
          <button
            type="button"
            className="btn mono"
            data-testid="3p-neutral-toggle"
            style={{ padding: '3px 7px', fontSize: 10.5, marginLeft: 'auto' }}
            onClick={() => {
              const nextN = !threePhase.neutralConnected;
              updateThreePhase({
                neutralConnected: nextN,
                openLines: { ...threePhase.openLines, N: !nextN },
              });
            }}
          >
            {threePhase.neutralConnected ? '4-Wire Grounded N' : '3-Wire Floating N'}
          </button>
        )}
      </div>

      {/* Variac Line Voltage & Unbalance Sliders */}
      <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 10.5, color: 'var(--ink-dim)' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span>Variac V_L {threePhase.lineVoltageRmsV}V</span>
          <input
            type="range"
            min={100}
            max={440}
            step={5}
            data-testid="3p-voltage-slider"
            value={threePhase.lineVoltageRmsV}
            onChange={(e) => updateThreePhase({ lineVoltageRmsV: Number(e.target.value) })}
          />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span>R Unbal {threePhase.unbalanceFactorR.toFixed(1)}×</span>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            data-testid="3p-unbalance-slider"
            value={threePhase.unbalanceFactorR}
            onChange={(e) => updateThreePhase({ unbalanceFactorR: Number(e.target.value) })}
          />
        </label>
      </div>
    </div>
  );
}
