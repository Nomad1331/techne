import { estimateEfficiencyFromOCSC, solveTransformerBench } from '@techne/engine';
import { Gauge } from 'lucide-react';
import { useLab } from '../store/labStore.js';

export function TransformerBenchPanel() {
  const { transformer, updateTransformer, setTransformerMode, solvedTransformer } = useLab();
  const res = solvedTransformer;

  // Compute OC at current Variac voltage & rated SC copper test to compare OC+SC efficiency vs LOAD
  const ocRef = solveTransformerBench({
    mode: 'OC',
    variacVoltageV: transformer.mode === 'LOAD' ? transformer.variacVoltageV : 230,
    frequencyHz: transformer.frequencyHz,
    loadResistanceOhms: 50,
  });
  const scRef = solveTransformerBench({
    mode: 'SC',
    variacVoltageV: 15,
    frequencyHz: transformer.frequencyHz,
    loadResistanceOhms: 50,
  });
  const ratedI1 = 1000 / 230;
  const wScRated = scRef.pCopperW * Math.pow(ratedI1 / Math.max(1e-4, scRef.i1A), 2);
  const loadFrac = res ? (res.v2V * res.i2A) / 1000 : 0.5;
  const predictedEff = estimateEfficiencyFromOCSC({
    ratedVa: 1000,
    w0CoreW: ocRef.pCoreW,
    wScFullLoadW: wScRated,
    loadFraction: loadFrac,
    powerFactor: 1.0,
  });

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
      data-testid="panel-transformer"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: '#38bdf8' }}>
          <Gauge size={14} />
          <span>1-PH TRANSFORMER (230/115V · 1 kVA)</span>
        </div>

        <div className="seg-group">
          {(['OC', 'SC', 'LOAD'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`seg-btn mono ${transformer.mode === m ? 'active' : ''}`}
              data-testid={`xf-mode-${m}`}
              onClick={() => setTransformerMode(m)}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Primary & Secondary Instrument Bank */}
      <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, fontSize: 10.5 }}>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>V1 / V2</div>
          <div style={{ color: '#38bdf8', fontWeight: 700 }} data-testid="xf-v2-v">
            {(res?.v1V ?? 0).toFixed(0)}V / {(res?.v2V ?? 0).toFixed(1)}V
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>I1 / I2</div>
          <div style={{ color: 'var(--ink)', fontWeight: 700 }}>
            {(res?.i1A ?? 0).toFixed(2)}A / {(res?.i2A ?? 0).toFixed(2)}A
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>Core W0</div>
          <div style={{ color: '#fbbf24', fontWeight: 700 }} data-testid="xf-pcore-w">
            {(res?.pCoreW ?? 0).toFixed(1)} W
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>Copper W_cu</div>
          <div style={{ color: '#f97316', fontWeight: 700 }} data-testid="xf-pcu-w">
            {(res?.pCopperW ?? 0).toFixed(1)} W
          </div>
        </div>
      </div>

      <div
        className="mono"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          background: '#0a0f15',
          padding: '6px 8px',
          borderRadius: 4,
          fontSize: 10.5,
        }}
        data-testid="xf-eff-summary"
      >
        <span>Wattmeter P_in = {(res?.pInputW ?? 0).toFixed(1)} W</span>
        <span style={{ color: '#22e56b', fontWeight: 600 }} data-testid="xf-eff-pct">
          {transformer.mode === 'LOAD'
            ? `Direct η = ${(res?.efficiencyPct ?? 0).toFixed(2)}% (OC+SC Pred: ${predictedEff.toFixed(2)}%)`
            : transformer.mode === 'OC'
              ? `OC Core Loss W0 = ${(res?.pCoreW ?? 0).toFixed(1)} W`
              : `SC Copper Wsc = ${(res?.pCopperW ?? 0).toFixed(1)} W`}
        </span>
      </div>

      <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 10.5, color: 'var(--ink-dim)' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
          <span>Variac {transformer.variacVoltageV}V</span>
          <input
            type="range"
            min={0}
            max={260}
            step={5}
            data-testid="xf-variac-slider"
            value={transformer.variacVoltageV}
            onChange={(e) => updateTransformer({ variacVoltageV: Number(e.target.value) })}
          />
        </label>

        {transformer.mode === 'LOAD' && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
            <span>Load R {transformer.loadResistanceOhms} Ω</span>
            <input
              type="range"
              min={15}
              max={150}
              step={5}
              data-testid="xf-load-slider"
              value={transformer.loadResistanceOhms}
              onChange={(e) => updateTransformer({ loadResistanceOhms: Number(e.target.value) })}
            />
          </label>
        )}
      </div>
    </div>
  );
}
