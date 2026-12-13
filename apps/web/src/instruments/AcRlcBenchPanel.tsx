import { Activity, Waves } from 'lucide-react';
import { useLab } from '../store/labStore.js';

export function AcRlcBenchPanel() {
  const { acRlc, updateAcRlc, solvedAcRlc, solvedAcSweep } = useLab();

  const iPh = solvedAcRlc?.branchCurrents.AMM;
  const iMa = (iPh?.mag ?? 0) * 1000;
  const phaseDeg = iPh?.phaseDeg ?? 0;
  const zMag = iPh && iPh.mag > 1e-6 ? acRlc.rmsV / iPh.mag : Number.POSITIVE_INFINITY;
  const omega = 2 * Math.PI * acRlc.frequencyHz;
  const xL = omega * acRlc.lHenries;
  const xC = 1 / Math.max(1e-12, omega * acRlc.cFarads);
  const loopOpen = (iPh?.mag ?? 0) < 1e-4;
  const atResonance = !loopOpen && Math.abs(phaseDeg) < 2.0;

  const fRes = solvedAcSweep?.resonantFrequencyHz ?? 1299.5;
  const qFactor = solvedAcSweep?.qFactor ?? 6.1;
  const bwHz = solvedAcSweep?.bandwidthHz ?? 212;
  const points = solvedAcSweep?.points ?? [];
  const maxCurrent = Math.max(0.01, ...points.map((p) => p.currentMagA));

  const W = 380;
  const H = 128;
  const padX = 28;
  const padY = 14;
  const fMin = 150;
  const fMax = 6000;
  const mapX = (f: number) =>
    padX +
    (Math.log10(Math.max(fMin, Math.min(fMax, f)) / fMin) / Math.log10(fMax / fMin)) * (W - padX * 2);
  const mapI = (a: number) => H - padY - (a / maxCurrent) * (H - padY * 2);
  const mapPhi = (deg: number) => H / 2 - (Math.max(-90, Math.min(90, deg)) / 90) * (H / 2 - padY);

  const curPoly = points.map((p) => `${mapX(p.frequencyHz).toFixed(1)},${mapI(p.currentMagA).toFixed(1)}`).join(' ');
  const phiPoly = points
    .map((p) => `${mapX(p.frequencyHz).toFixed(1)},${mapPhi(p.impedancePhaseDeg).toFixed(1)}`)
    .join(' ');
  const cursorX = mapX(acRlc.frequencyHz);

  return (
    <div
      style={{
        border: '1px solid rgba(56, 189, 248, 0.35)',
        borderRadius: 5,
        background: '#091017',
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
      data-testid="panel-ac-rlc"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: '#38bdf8' }}>
          <Waves size={14} />
          <span>SERIES RLC DECADE RACK · AC PHASOR MNA</span>
        </div>

        <span
          className="mono"
          data-testid="rlc-resonance-badge"
          style={{
            fontSize: 10,
            padding: '2px 7px',
            borderRadius: 3,
            fontWeight: 600,
            background: loopOpen
              ? 'rgba(255,56,92,0.18)'
              : atResonance
                ? 'rgba(34,229,107,0.18)'
                : 'rgba(56,189,248,0.14)',
            color: loopOpen ? '#ff7a93' : atResonance ? '#22e56b' : '#7dd3fc',
          }}
        >
          {loopOpen
            ? 'OPEN CIRCUIT'
            : atResonance
              ? 'RESONANCE LOCK (φ ≈ 0°)'
              : xL > xC
                ? 'INDUCTIVE LAG'
                : 'CAPACITIVE LEAD'}
        </span>
      </div>

      {/* Live Resonance Bell & Phase Bode SVG */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        style={{ background: '#040a07', borderRadius: 4, border: '1px solid #163024', display: 'block' }}
        data-testid="rlc-sweep-svg"
      >
        <line x1={padX} y1={H / 2} x2={W - padX} y2={H / 2} stroke="rgba(255,255,255,0.14)" strokeDasharray="3 3" />
        <line x1={mapX(fRes)} y1={padY} x2={mapX(fRes)} y2={H - padY} stroke="rgba(34,229,107,0.3)" strokeDasharray="3 3" />
        <line x1={cursorX} y1={padY} x2={cursorX} y2={H - padY} stroke="#fbbf24" strokeWidth={1.3} />

        {points.length > 1 && <polyline fill="none" stroke="#38bdf8" strokeWidth={1.4} strokeOpacity={0.75} points={phiPoly} />}
        {points.length > 1 && <polyline fill="none" stroke="#22e56b" strokeWidth={2.2} points={curPoly} />}

        {!loopOpen && <circle cx={cursorX} cy={mapI(iPh?.mag ?? 0)} r={4} fill="#22e56b" stroke="#040a07" strokeWidth={1.2} />}
        <text x={mapX(fRes)} y={padY - 2} textAnchor="middle" fill="#4ade80" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
          f_r {fRes.toFixed(0)}Hz
        </text>
      </svg>

      {/* Live Meters */}
      <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, fontSize: 10.5 }}>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>I_RMS</div>
          <div style={{ color: '#22e56b', fontWeight: 700 }} data-testid="rlc-current-ma">
            {iMa.toFixed(1)} mA
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>Phase ∠I</div>
          <div style={{ color: '#38bdf8', fontWeight: 700 }} data-testid="rlc-phase-deg">
            {phaseDeg.toFixed(1)}°
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>|Z|</div>
          <div style={{ color: 'var(--ink)', fontWeight: 700 }}>
            {Number.isFinite(zMag) && zMag < 1e6 ? `${zMag.toFixed(1)} Ω` : 'OPEN'}
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>Q · BW</div>
          <div style={{ color: '#fbbf24', fontWeight: 700 }}>{qFactor.toFixed(2)} · {bwHz.toFixed(0)}Hz</div>
        </div>
      </div>

      {/* Component Reactive Drops */}
      <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-dim)' }} data-testid="rlc-v-boxes">
        <span>V_R = {((iPh?.mag ?? 0) * acRlc.rOhms).toFixed(2)}V</span>
        <span>V_L = {((iPh?.mag ?? 0) * xL).toFixed(2)}V</span>
        <span>V_C = {((iPh?.mag ?? 0) * xC).toFixed(2)}V</span>
        <span>
          <Activity size={10} style={{ verticalAlign: 'middle', marginRight: 2 }} />
          f_r = {fRes.toFixed(1)} Hz
        </span>
      </div>

      {/* Frequency & Amplitude Sliders + Tune Button */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--rule-soft)', paddingTop: 7 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, flex: 1 }}>
            <span>Freq {acRlc.frequencyHz} Hz</span>
            <input
              type="range"
              min={150}
              max={6000}
              step={10}
              data-testid="rlc-freq-slider"
              value={acRlc.frequencyHz}
              onChange={(e) => updateAcRlc({ frequencyHz: Number(e.target.value) })}
            />
          </label>
          <button
            type="button"
            className="btn mono"
            style={{ padding: '3px 8px', fontSize: 10.5, color: '#22e56b', borderColor: 'rgba(34,229,107,0.45)' }}
            data-testid="rlc-tune-res-btn"
            onClick={() => updateAcRlc({ frequencyHz: Math.round(fRes) })}
          >
            Tune f_r ({Math.round(fRes)}Hz)
          </button>
        </div>

        {/* R / L / C Decade Substitutions */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          <select
            className="exp-select mono"
            style={{ padding: '3px 6px', fontSize: 10.5 }}
            data-testid="rlc-r-select"
            value={acRlc.rOhms}
            onChange={(e) => updateAcRlc({ rOhms: Number(e.target.value) })}
          >
            {[10, 20, 50, 100].map((v) => (
              <option key={v} value={v}>
                R = {v} Ω
              </option>
            ))}
          </select>

          <select
            className="exp-select mono"
            style={{ padding: '3px 6px', fontSize: 10.5 }}
            data-testid="rlc-l-select"
            value={acRlc.lHenries}
            onChange={(e) => updateAcRlc({ lHenries: Number(e.target.value) })}
          >
            {[0.005, 0.01, 0.015, 0.03].map((v) => (
              <option key={v} value={v}>
                L = {(v * 1000).toFixed(0)} mH
              </option>
            ))}
          </select>

          <select
            className="exp-select mono"
            style={{ padding: '3px 6px', fontSize: 10.5 }}
            data-testid="rlc-c-select"
            value={acRlc.cFarads}
            onChange={(e) => updateAcRlc({ cFarads: Number(e.target.value) })}
          >
            {[0.22e-6, 0.47e-6, 1e-6, 2.2e-6].map((v) => (
              <option key={v} value={v}>
                C = {(v * 1e6).toFixed(2)} μF
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
