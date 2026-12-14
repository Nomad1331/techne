import type { DmmMode, TerminalRef } from '@techne/engine';
import { useLab } from '../store/labStore.js';

const DMM_DIAL_MODES: Array<{ mode: DmmMode; short: string; label: string }> = [
  { mode: 'OFF', short: 'OFF', label: 'Power Off' },
  { mode: 'AC_VOLTS', short: 'V~', label: 'AC Volts (RMS AC-coupled)' },
  { mode: 'DC_UA', short: 'μA', label: 'DC Microamps (200μ–mA)' },
  { mode: 'DC_MA', short: 'mA', label: 'DC Milliamps (2m–200m)' },
  { mode: 'DC_10A', short: '10A', label: 'DC 10A High Current (Use 20A/10A Jack)' },
  { mode: 'DIODE', short: '->|', label: 'Diode Forward Drop (O.L > 3.2V)' },
  { mode: 'OHMS', short: 'Ω', label: 'Resistance (Power Off)' },
  { mode: 'DC_VOLTS', short: 'V⎓', label: 'DC Volts' },
];

export function DigitalMultimeter() {
  const { dmm, updateDmm, resetDmmFuse, solved, selectedHole, setSelectedHole, addWire } = useLab();
  const reading = solved.dmmReading;
  const fuseBlown = dmm.fuseBlown || Boolean(reading?.fuseBlown);

  const socketMismatch =
    (dmm.mode === 'DC_10A' && dmm.socket !== '10A') ||
    (dmm.mode !== 'DC_10A' && dmm.mode !== 'OFF' && dmm.socket === '10A');

  const displayText =
    dmm.mode === 'OFF'
      ? 'OFF'
      : fuseBlown
        ? 'FUSE'
        : reading
          ? !Number.isFinite(reading.value)
            ? `O.L ${reading.unit}`
            : `${reading.value.toFixed(Math.abs(reading.value) < 10 ? 3 : 2)} ${reading.unit}`
          : '0.000';

  const handleJackClick = (term: TerminalRef) => {
    if (!selectedHole) {
      setSelectedHole(term);
      return;
    }
    if (selectedHole === term) {
      setSelectedHole(null);
      return;
    }
    addWire(selectedHole, term, term === 'DMM:COM' ? '#1e293b' : '#ef4444');
    setSelectedHole(null);
  };

  return (
    <div
      style={{
        border: '1px solid rgba(245,158,11,0.35)',
        borderRadius: 5,
        background: '#14120c',
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-dmm"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: '#fbbf24' }}>
          DIGITAL MULTIMETER · TRUE-RMS
        </span>
        {socketMismatch && (
          <span
            className="mono"
            style={{ fontSize: 10, color: '#fbbf24', background: 'rgba(245,158,11,0.16)', padding: '1px 6px', borderRadius: 3 }}
            data-testid="dmm-socket-warning"
          >
            Check Red Lead Socket!
          </span>
        )}
      </div>

      {/* LCD Readout */}
      <div
        className="mono"
        data-testid="dmm-lcd"
        style={{
          background: '#6e7c66',
          color: fuseBlown ? '#7f1d1d' : '#0c1610',
          border: '2px solid #2b261b',
          borderRadius: 4,
          padding: '7px 12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          fontWeight: 700,
        }}
      >
        <span style={{ fontSize: 10.5, opacity: 0.8 }}>{dmm.mode}</span>
        <span style={{ fontSize: 22, letterSpacing: '0.04em' }}>{displayText}</span>
      </div>

      {/* Rotary Mode Selector Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
        {DMM_DIAL_MODES.map((item) => {
          const active = dmm.mode === item.mode;
          return (
            <button
              key={item.mode}
              type="button"
              className="btn mono"
              title={item.label}
              data-testid={`dmm-mode-${item.mode}`}
              onClick={() => updateDmm({ mode: item.mode })}
              style={{
                justifyContent: 'center',
                padding: '4px 6px',
                fontSize: 11,
                borderColor: active ? '#f59e0b' : 'var(--rule)',
                background: active ? 'rgba(245,158,11,0.2)' : 'var(--bg-elevated)',
                color: active ? '#fde68a' : 'var(--ink-dim)',
              }}
            >
              {item.short}
            </button>
          );
        })}
      </div>

      {/* Physical Input Jacks (10A | VOmA | COM) & Fuse Reset */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 10, color: 'var(--ink-mute)' }}>
            RED LEAD:
          </span>
          <button
            type="button"
            className="btn mono"
            style={{
              padding: '3px 7px',
              fontSize: 10.5,
              borderColor: dmm.socket === 'VOmA' ? '#ef4444' : 'var(--rule)',
              color: dmm.socket === 'VOmA' ? '#fca5a5' : 'var(--ink-dim)',
            }}
            data-testid="dmm-socket-voma"
            onClick={() => updateDmm({ socket: 'VOmA' })}
          >
            VΩmA
          </button>
          <button
            type="button"
            className="btn mono"
            style={{
              padding: '3px 7px',
              fontSize: 10.5,
              borderColor: dmm.socket === '10A' ? '#ef4444' : 'var(--rule)',
              color: dmm.socket === '10A' ? '#fca5a5' : 'var(--ink-dim)',
            }}
            data-testid="dmm-socket-10a"
            onClick={() => updateDmm({ socket: '10A' })}
          >
            10A FUSED
          </button>
        </div>

        <div style={{ display: 'flex', gap: 5 }}>
          <button
            type="button"
            className="btn mono"
            style={{
              padding: '3px 7px',
              fontSize: 10,
              borderColor: selectedHole === 'DMM:COM' ? 'var(--trace)' : 'var(--rule)',
            }}
            data-testid="post-dmm-com"
            onClick={() => handleJackClick('DMM:COM')}
          >
            COM
          </button>
          <button
            type="button"
            className="btn mono"
            style={{
              padding: '3px 7px',
              fontSize: 10,
              borderColor:
                selectedHole === (dmm.socket === '10A' ? 'DMM:10A' : 'DMM:VOmA')
                  ? 'var(--trace)'
                  : 'rgba(239,68,68,0.4)',
            }}
            data-testid="post-dmm-pos"
            onClick={() => handleJackClick(dmm.socket === '10A' ? 'DMM:10A' : 'DMM:VOmA')}
          >
            + ({dmm.socket})
          </button>

          {fuseBlown && (
            <button
              type="button"
              className="btn btn-danger mono"
              style={{ padding: '3px 7px', fontSize: 10 }}
              data-testid="dmm-reset-fuse"
              onClick={resetDmmFuse}
            >
              Reset Fuse
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
