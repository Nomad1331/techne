import { Activity, Waves } from 'lucide-react';
import { useLab } from '../store/labStore.js';

export function SignalScopeRack() {
  const { fgen, updateFgen, solved, wires, solvedTransient } = useLab();

  const ch1Net = solved.netlist.terminalToNet['CRO:CH1'];
  const ch2Net = solved.netlist.terminalToNet['CRO:CH2'];
  const gndNet = solved.netlist.terminalToNet['CRO:GND'];

  const wireExists = (term: string) => wires.some((w) => w.from === term || w.to === term);
  const ch1Connected = ch1Net !== undefined && wireExists('CRO:CH1');
  const ch2Connected = ch2Net !== undefined && wireExists('CRO:CH2');
  const gndConnected = gndNet !== undefined && wireExists('CRO:GND');

  const samples = solvedTransient?.samples ?? [];
  // Inspect settled cycles after coupling-capacitor startup transient
  const traceSamples = samples.length >= 60 ? samples.slice(Math.floor(samples.length * 0.55)) : samples;

  const ch1Trace = traceSamples.map((s) =>
    ch1Connected && gndConnected ? (s.nodeVoltages[ch1Net] ?? 0) - (s.nodeVoltages[gndNet] ?? 0) : 0,
  );
  const ch2Trace = traceSamples.map((s) =>
    ch2Connected && gndConnected ? (s.nodeVoltages[ch2Net] ?? 0) - (s.nodeVoltages[gndNet] ?? 0) : 0,
  );

  const v1Min = ch1Trace.length ? Math.min(...ch1Trace) : 0;
  const v1Max = ch1Trace.length ? Math.max(...ch1Trace) : 0;
  const v1pp = v1Max - v1Min;

  const v2Min = ch2Trace.length ? Math.min(...ch2Trace) : 0;
  const v2Max = ch2Trace.length ? Math.max(...ch2Trace) : 0;
  const v2pp = v2Max - v2Min;
  const gainAbs = v1pp > 1e-4 ? v2pp / v1pp : 0;

  // Detect authentic flat-top/bottom clipping without Math.clamp:
  // A pure sine spends ~10.1% within top/bottom 5% peak band; saturation/cutoff slamming exceeds 19% dwell or >35% asymmetry
  let isClipping = false;
  if (ch2Trace.length >= 20 && v2pp > 0.5) {
    const mid = (v2Max + v2Min) * 0.5;
    const half = v2pp * 0.5;
    const nearTop = ch2Trace.filter((v) => v >= mid + half * 0.95).length / ch2Trace.length;
    const nearBot = ch2Trace.filter((v) => v <= mid - half * 0.95).length / ch2Trace.length;
    const asym = Math.abs(v2Max + v2Min) / v2pp;
    isClipping = nearTop > 0.19 || nearBot > 0.19 || asym > 0.35;
  }

  const W = 380;
  const H = 136;
  const padX = 12;
  const padY = 12;
  const scaleIn = Math.max(0.05, v1pp * 0.65);
  const scaleOut = Math.max(1.0, v2pp * 0.65);

  const buildPolyline = (arr: number[], scale: number) => {
    if (arr.length < 2) return '';
    return arr
      .map((v, i) => {
        const x = padX + (i / (arr.length - 1)) * (W - padX * 2);
        const y = H / 2 - (v / scale) * (H / 2 - padY);
        return `${x.toFixed(1)},${Math.max(4, Math.min(H - 4, y)).toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div
      style={{
        border: '1px solid rgba(56, 189, 248, 0.35)',
        borderRadius: 5,
        background: '#091017',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-fgen-cro"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: '#38bdf8' }}>
          <Waves size={14} />
          <span>FUNCTION GEN + DUAL-TRACE CRO</span>
        </div>

        <span
          className="mono"
          data-testid="cro-clipping-badge"
          style={{
            fontSize: 10,
            padding: '2px 7px',
            borderRadius: 3,
            fontWeight: 600,
            background: isClipping ? 'rgba(255,56,92,0.2)' : 'rgba(34,229,107,0.14)',
            color: isClipping ? '#ff7a93' : '#4ade80',
          }}
        >
          {!fgen.enabled ? 'SIG OFF' : isClipping ? 'CLIPPING DISTORTION' : 'CLASS-A LINEAR'}
        </span>
      </div>

      {/* CRO Phosphor Graticule Screen */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        style={{ background: '#040a07', borderRadius: 4, border: '1px solid #163024', display: 'block' }}
        data-testid="cro-screen-svg"
      >
        {[0.25, 0.5, 0.75].map((k) => (
          <g key={k}>
            <line x1={0} y1={H * k} x2={W} y2={H * k} stroke="rgba(34,229,107,0.12)" strokeDasharray={k === 0.5 ? '' : '3 3'} />
            <line x1={W * k} y1={0} x2={W * k} y2={H} stroke="rgba(34,229,107,0.12)" strokeDasharray={k === 0.5 ? '' : '3 3'} />
          </g>
        ))}

        {ch1Connected && ch1Trace.length > 1 && (
          <polyline
            fill="none"
            stroke="#38bdf8"
            strokeWidth={1.6}
            strokeOpacity={0.85}
            points={buildPolyline(ch1Trace, scaleIn)}
            data-testid="cro-trace-ch1"
          />
        )}
        {ch2Connected && ch2Trace.length > 1 && (
          <polyline
            fill="none"
            stroke={isClipping ? '#f59e0b' : '#22e56b'}
            strokeWidth={2.2}
            points={buildPolyline(ch2Trace, scaleOut)}
            data-testid="cro-trace-ch2"
          />
        )}
      </svg>

      {/* CRO Measurements */}
      <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--ink-dim)' }}>
        <span style={{ color: '#38bdf8' }} data-testid="cro-vin-pp">
          CH1 Vin: {(v1pp * 1000).toFixed(0)} mVpp
        </span>
        <span style={{ color: isClipping ? '#fbbf24' : '#4ade80' }} data-testid="cro-vout-pp">
          CH2 Vout: {v2pp.toFixed(2)} Vpp
        </span>
        <span style={{ color: 'var(--ink)' }} data-testid="cro-gain">
          <Activity size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
          |Av| = {gainAbs.toFixed(1)}×
        </span>
      </div>

      {/* Function Generator Controls */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderTop: '1px solid var(--rule-soft)', paddingTop: 7 }}>
        <button
          type="button"
          className="btn mono"
          style={{ padding: '3px 8px', fontSize: 10.5, color: fgen.enabled ? '#22e56b' : 'var(--ink-mute)' }}
          onClick={() => updateFgen({ enabled: !fgen.enabled })}
        >
          {fgen.enabled ? 'GEN ON' : 'GEN OFF'}
        </button>

        <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: 'var(--ink-dim)' }}>
          <span>Amp {fgen.amplitudeMv} mV</span>
          <input
            type="range"
            min={5}
            max={250}
            step={5}
            data-testid="fgen-amp-slider"
            value={fgen.amplitudeMv}
            onChange={(e) => updateFgen({ amplitudeMv: Number(e.target.value) })}
          />
        </label>

        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className="btn mono"
            style={{ padding: '2px 6px', fontSize: 10 }}
            data-testid="fgen-preset-linear"
            onClick={() => updateFgen({ amplitudeMv: 15, enabled: true })}
          >
            15mV Linear
          </button>
          <button
            type="button"
            className="btn mono"
            style={{ padding: '2px 6px', fontSize: 10, borderColor: 'rgba(245,158,11,0.45)', color: '#fbbf24' }}
            data-testid="fgen-preset-clip"
            onClick={() => updateFgen({ amplitudeMv: 180, enabled: true })}
          >
            180mV Overdrive
          </button>
        </div>

        <select
          className="exp-select mono"
          style={{ width: 92, padding: '2px 5px', fontSize: 10.5 }}
          value={fgen.frequencyHz}
          data-testid="fgen-freq-select"
          onChange={(e) => updateFgen({ frequencyHz: Number(e.target.value) })}
        >
          <option value={500}>500 Hz</option>
          <option value={1000}>1 kHz</option>
          <option value={2000}>2 kHz</option>
          <option value={5000}>5 kHz</option>
        </select>
      </div>
    </div>
  );
}
