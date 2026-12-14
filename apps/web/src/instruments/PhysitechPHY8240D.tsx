import type { SupplyState, TerminalRef } from '@techne/engine';
import type { PsuChannelConfig } from '../data/experiments.js';
import { useLab } from '../store/labStore.js';
import { RotaryKnob } from './RotaryKnob.js';

function formatLedDigits(
  cfg: PsuChannelConfig,
  solved: SupplyState | null,
): string {
  if (!cfg.powerOn) return '---';
  if (cfg.fuseBlown || solved?.fuseBlown) return 'FUS';
  if (cfg.displayMode === 'AMPS') {
    const amps = Math.abs(solved?.outputCurrentA ?? 0);
    return amps >= 10 ? Math.min(99.9, amps).toFixed(2).padStart(4, '0') : amps.toFixed(3);
  }
  const volts = solved ? Math.abs(solved.terminalVoltageV) : Math.abs(cfg.coarseV + cfg.fineV);
  return Math.min(999.9, volts).toFixed(1).padStart(4, '0');
}

function ChannelBay({
  ch,
  label,
  cfg,
  solved,
  maxCoarseV,
}: {
  ch: 'ch1' | 'ch2';
  label: string;
  cfg: PsuChannelConfig;
  solved: SupplyState | null;
  maxCoarseV: number;
}) {
  const { updatePsuChannel, resetPsuFuse, selectedHole, setSelectedHole, addWire } = useLab();

  const prefix = ch === 'ch1' ? 'PHY8240D:CH1' : 'PHY8240D:CH2';
  const negTerm = `${prefix}-` as TerminalRef;
  const posTerm = `${prefix}+` as TerminalRef;
  const isCc = cfg.powerOn && solved?.mode === 'CC';
  const isFuse = cfg.fuseBlown || Boolean(solved?.fuseBlown);

  const handlePostClick = (term: TerminalRef) => {
    if (!selectedHole) {
      setSelectedHole(term);
      return;
    }
    if (selectedHole === term) {
      setSelectedHole(null);
      return;
    }
    addWire(selectedHole, term, term.endsWith('+') ? '#ef4444' : '#1e293b');
    setSelectedHole(null);
  };

  return (
    <div
      style={{
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 4,
        background: '#161a21',
        padding: '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span className="mono" style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--ink-dim)' }}>
          {label}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span
            className="mono"
            style={{
              fontSize: 9.5,
              padding: '1px 5px',
              borderRadius: 3,
              background: isFuse
                ? 'rgba(255,56,92,0.2)'
                : isCc
                  ? 'rgba(245,158,11,0.22)'
                  : 'rgba(34,229,107,0.12)',
              color: isFuse ? '#ff7a93' : isCc ? '#fbbf24' : '#4ade80',
            }}
            data-testid={`psu-${ch}-mode`}
          >
            {!cfg.powerOn ? 'OFF' : isFuse ? 'FUSE BLOWN' : isCc ? 'CC LIMIT' : 'CV'}
          </span>

          <button
            type="button"
            className="btn"
            style={{
              padding: '2px 7px',
              fontSize: 10,
              fontFamily: 'var(--mono)',
              color: cfg.powerOn ? 'var(--led-green)' : 'var(--ink-mute)',
            }}
            data-testid={`psu-${ch}-power`}
            onClick={() => updatePsuChannel(ch, { powerOn: !cfg.powerOn })}
          >
            {cfg.powerOn ? 'PWR ON' : 'PWR OFF'}
          </button>
        </div>
      </div>

      {/* 7-segment LED Display + VOLTS/AMPS + INT/EXT switches */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div
          className="mono"
          data-testid={`psu-${ch}-led`}
          style={{
            flex: 1,
            background: '#050806',
            border: '2px solid #0c1015',
            borderRadius: 4,
            padding: '6px 10px',
            textAlign: 'right',
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: !cfg.powerOn ? '#152219' : isFuse ? '#ff385c' : '#22e56b',
            textShadow: cfg.powerOn
              ? isFuse
                ? '0 0 8px rgba(255,56,92,0.55)'
                : '0 0 8px rgba(34,229,107,0.45)'
              : 'none',
          }}
        >
          {formatLedDigits(cfg, solved)}
          <span style={{ fontSize: 11, marginLeft: 5, opacity: 0.78 }}>
            {cfg.displayMode === 'AMPS' ? 'A' : 'V'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button
            type="button"
            className="btn"
            title="Meter Display Switch: toggles LED readout between Output Voltage (V) and Live Output Current (A). To limit current as a CC source, turn I-LIMIT below V/R."
            style={{ padding: '3px 7px', fontSize: 10, fontFamily: 'var(--mono)' }}
            data-testid={`psu-${ch}-display-toggle`}
            onClick={() =>
              updatePsuChannel(ch, { displayMode: cfg.displayMode === 'VOLTS' ? 'AMPS' : 'VOLTS' })
            }
          >
            {cfg.displayMode === 'VOLTS' ? 'VOLTS ▲' : 'AMPS ▼'}
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: '3px 7px', fontSize: 10, fontFamily: 'var(--mono)' }}
            data-testid={`psu-${ch}-ref-toggle`}
            onClick={() =>
              updatePsuChannel(ch, { refMode: cfg.refMode === 'INT' ? 'EXT' : 'INT' })
            }
          >
            {cfg.refMode}
          </button>
        </div>
      </div>

      {/* Rotary Knobs: COARSE (1V) + FINE (0.05V) + CURRENT LIMIT */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
        <RotaryKnob
          label="COARSE"
          value={cfg.coarseV}
          min={0}
          max={maxCoarseV}
          step={maxCoarseV > 30 ? 5 : 1}
          unit="V"
          colorScheme="grey"
          disabled={!cfg.powerOn}
          testId={`psu-${ch}-coarse`}
          onChange={(coarseV) => updatePsuChannel(ch, { coarseV })}
        />
        <RotaryKnob
          label="FINE"
          value={cfg.fineV}
          min={0}
          max={1}
          step={0.05}
          unit="V"
          colorScheme="cream"
          disabled={!cfg.powerOn}
          testId={`psu-${ch}-fine`}
          onChange={(fineV) => updatePsuChannel(ch, { fineV })}
        />
        <RotaryKnob
          label="I-LIMIT"
          value={cfg.currentLimitA}
          min={0.01}
          max={1.5}
          step={0.01}
          unit="A"
          colorScheme="cream"
          disabled={!cfg.powerOn}
          testId={`psu-${ch}-ilimit`}
          onChange={(currentLimitA) => updatePsuChannel(ch, { currentLimitA })}
        />
      </div>

      {cfg.powerOn && cfg.displayMode === 'AMPS' && (
        <div className="mono" style={{ fontSize: 9.5, color: isCc ? '#fbbf24' : 'var(--ink-mute)', lineHeight: 1.35 }}>
          {isCc
            ? `CC Regulating at I-LIMIT ${(cfg.currentLimitA * 1000).toFixed(0)} mA (Voltage clamped to ${(solved?.terminalVoltageV ?? 0).toFixed(2)}V)`
            : `Meter: Live Current (${((solved?.outputCurrentA ?? 0) * 1000).toFixed(2)} mA) · Lower I-LIMIT for CC mode`}
        </div>
      )}

      {/* Output Banana Binding Posts & Fuse Reset */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          paddingTop: 6,
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn"
            style={{
              padding: '3px 8px',
              fontSize: 10.5,
              fontFamily: 'var(--mono)',
              borderColor: selectedHole === negTerm ? 'var(--trace)' : 'rgba(255,255,255,0.2)',
            }}
            data-testid={`post-${ch}-neg`}
            onClick={() => handlePostClick(negTerm)}
            title={`Click to wire from ${negTerm}`}
          >
            <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#111827', border: '1px solid #9ca3af' }} />
            - (BLK)
          </button>
          <button
            type="button"
            className="btn"
            style={{
              padding: '3px 8px',
              fontSize: 10.5,
              fontFamily: 'var(--mono)',
              borderColor: selectedHole === posTerm ? 'var(--trace)' : 'rgba(239,68,68,0.45)',
            }}
            data-testid={`post-${ch}-pos`}
            onClick={() => handlePostClick(posTerm)}
            title={`Click to wire from ${posTerm}`}
          >
            <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#dc2626', border: '1px solid #fca5a5' }} />
            + (RED)
          </button>
        </div>

        {isFuse && (
          <button
            type="button"
            className="btn btn-danger"
            style={{ padding: '3px 7px', fontSize: 10, fontFamily: 'var(--mono)' }}
            data-testid={`psu-${ch}-reset-fuse`}
            onClick={() => resetPsuFuse(ch)}
          >
            Reset Fuse
          </button>
        )}
      </div>
    </div>
  );
}

export function PhysitechPHY8240D({ showCh2 = true }: { showCh2?: boolean }) {
  const { psu, psuHvUnlocked, setPsuHvUnlocked, solved, updatePsuChannel } = useLab();
  const maxCoarseV = psuHvUnlocked ? 250 : 30;
  const mainsOn = psu.ch1.powerOn || psu.ch2.powerOn;

  const toggleMains = () => {
    const next = !mainsOn;
    updatePsuChannel('ch1', { powerOn: next });
    updatePsuChannel('ch2', { powerOn: next });
  };

  return (
    <div
      style={{
        border: '1px solid var(--rule)',
        borderRadius: 5,
        background: '#11141a',
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-phy8240d"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <div className="mono" style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.04em' }}>
          PHYSITECH <span style={{ color: 'var(--led-green)' }}>PHY 8240D</span> · DUAL DC RPS
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn mono"
            data-testid="psu-main-power"
            title="Master Mains POWER toggle for both CH 1 and CH 2"
            style={{
              padding: '2px 7px',
              fontSize: 9.5,
              borderColor: mainsOn ? 'var(--led-green)' : 'var(--rule)',
              color: mainsOn ? 'var(--led-green)' : 'var(--ink-mute)',
            }}
            onClick={toggleMains}
          >
            {mainsOn ? 'MAINS: ON' : 'MAINS: OFF'}
          </button>
          <button
            type="button"
            className="btn mono"
            data-testid="psu-hv-toggle"
            title="Real PHY 8240D hardware is 0-30 V per channel. Click to unlock up to 250 V."
            style={{
              padding: '2px 7px',
              fontSize: 9.5,
              borderColor: psuHvUnlocked ? 'var(--amber)' : 'var(--rule)',
              color: psuHvUnlocked ? 'var(--amber)' : 'var(--ink-dim)',
            }}
            onClick={() => {
              const next = !psuHvUnlocked;
              setPsuHvUnlocked(next);
              if (!next) {
                if (psu.ch1.coarseV > 30) updatePsuChannel('ch1', { coarseV: 30 });
                if (psu.ch2.coarseV > 30) updatePsuChannel('ch2', { coarseV: 30 });
              }
            }}
          >
            {psuHvUnlocked ? 'HV UNLOCKED (0–250V)' : '0–30V SPEC · Unlock HV'}
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: showCh2 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
          gap: 8,
        }}
      >
        <ChannelBay
          ch="ch1"
          label={showCh2 ? 'CH 1 (LEFT)' : 'CH 1 (MAIN OUTPUT)'}
          cfg={psu.ch1}
          solved={solved.ch1State}
          maxCoarseV={maxCoarseV}
        />
        {showCh2 && (
          <ChannelBay
            ch="ch2"
            label="CH 2 (RIGHT)"
            cfg={psu.ch2}
            solved={solved.ch2State}
            maxCoarseV={maxCoarseV}
          />
        )}
      </div>
    </div>
  );
}
