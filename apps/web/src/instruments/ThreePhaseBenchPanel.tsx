import { Zap } from 'lucide-react';
import { useLab } from '../store/labStore.js';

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
        gap: 9,
      }}
      data-testid="panel-three-phase"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: '#fbbf24' }}>
          <Zap size={14} />
          <span>415V 3-PHASE STAR / DELTA LOAD CONSOLE</span>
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
            onClick={() => updateThreePhase({ neutralConnected: !threePhase.neutralConnected })}
          >
            {threePhase.neutralConnected ? '4-Wire Grounded N' : '3-Wire Floating N'}
          </button>
        )}
      </div>

      {/* Variac Line Voltage & Unbalance Sliders */}
      <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 10.5, color: 'var(--ink-dim)' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span>V_L {threePhase.lineVoltageRmsV}V</span>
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
          <span>Z1 Unbal {threePhase.unbalanceFactorR.toFixed(1)}×</span>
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
