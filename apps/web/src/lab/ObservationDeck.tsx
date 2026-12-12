import { useState } from 'react';
import { AlertTriangle, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { CircuitComponent } from '@techne/engine';
import { WAVELENGTH_FILTERS } from '../data/experiments.js';
import { useLab } from '../store/labStore.js';

function PlotChart({
  title,
  xLabel,
  yLabel,
  points,
}: {
  title: string;
  xLabel: string;
  yLabel: string;
  points: Array<{ x: number; y: number; label: string }>;
}) {
  const W = 380;
  const H = 152;
  const padL = 44;
  const padR = 14;
  const padT = 18;
  const padB = 28;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs, minX + 1) : 10;
  const minY = ys.length ? Math.min(0, ...ys) : 0;
  const maxY = ys.length ? Math.max(...ys, minY + 1) : 10;

  const mapX = (x: number) =>
    padL + ((x - minX) / Math.max(1e-6, maxX - minX)) * (W - padL - padR);
  const mapY = (y: number) =>
    H - padB - ((y - minY) / Math.max(1e-6, maxY - minY)) * (H - padT - padB);

  const sorted = [...points].sort((a, b) => a.x - b.x);
  const polyPoints = sorted.map((p) => `${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`).join(' ');

  return (
    <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 6 }}>
      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', marginBottom: 4 }}>
        {title}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: 'block' }} data-testid="observation-plot">
        <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="rgba(255,255,255,0.22)" />
        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="rgba(255,255,255,0.22)" />

        <text x={(padL + W - padR) / 2} y={H - 6} textAnchor="middle" fill="#64748b" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
          {xLabel}
        </text>
        <text
          x={12}
          y={(padT + H - padB) / 2}
          textAnchor="middle"
          fill="#64748b"
          fontSize={9.5}
          fontFamily="IBM Plex Mono, monospace"
          transform={`rotate(-90, 12, ${(padT + H - padB) / 2})`}
        >
          {yLabel}
        </text>

        <text x={padL - 5} y={padT + 6} textAnchor="end" fill="#64748b" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
          {maxY.toFixed(1)}
        </text>
        <text x={padL - 5} y={H - padB} textAnchor="end" fill="#64748b" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
          {minY.toFixed(1)}
        </text>
        <text x={padL} y={H - padB + 11} textAnchor="middle" fill="#64748b" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
          {minX.toFixed(0)}
        </text>
        <text x={W - padR} y={H - padB + 11} textAnchor="end" fill="#64748b" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
          {maxX.toFixed(0)}
        </text>

        {sorted.length >= 2 && (
          <polyline fill="none" stroke="#3fe4ff" strokeWidth={2} points={polyPoints} />
        )}
        {sorted.map((p, idx) => (
          <circle
            key={idx}
            cx={mapX(p.x)}
            cy={mapY(p.y)}
            r={3.5}
            fill="#22e56b"
            stroke="#07080a"
            strokeWidth={1}
          >
            <title>{`${p.label}: (${p.x}, ${p.y})`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

export function ObservationDeck() {
  const {
    spec,
    mode,
    dmm,
    components,
    observations,
    solved,
    guidedProgress,
    setVariableLoadOhms,
    toggleComponentPresent,
    addComponent,
    clearObservations,
  } = useLab();

  const [newKind, setNewKind] = useState<'resistor' | 'zener' | 'diode'>('resistor');
  const [newOhms, setNewOhms] = useState(1000);
  const [pinA, setPinA] = useState('B30');
  const [pinB, setPinB] = useState('B38');

  // Explicit Parallel Ammeter Mistake Check
  const isAmmeterMode = dmm.mode === 'DC_UA' || dmm.mode === 'DC_MA' || dmm.mode === 'DC_10A';
  const dmmNetPos = solved.netlist.terminalToNet[dmm.socket === '10A' ? 'DMM:10A' : 'DMM:VOmA'];
  const dmmNetNeg = solved.netlist.terminalToNet['DMM:COM'];
  const ch1Pos = solved.netlist.terminalToNet['PHY8240D:CH1+'];
  const ch1Neg = solved.netlist.terminalToNet['PHY8240D:CH1-'];
  const ch2Pos = solved.netlist.terminalToNet['PHY8240D:CH2+'];
  const ch2Neg = solved.netlist.terminalToNet['PHY8240D:CH2-'];

  const parallelAmmeterViolation =
    isAmmeterMode &&
    dmmNetPos !== undefined &&
    dmmNetNeg !== undefined &&
    (((dmmNetPos === ch1Pos && dmmNetNeg === ch1Neg) ||
      (dmmNetPos === ch1Neg && dmmNetNeg === ch1Pos)) ||
      ((dmmNetPos === ch2Pos && dmmNetNeg === ch2Neg) ||
        (dmmNetPos === ch2Neg && dmmNetNeg === ch2Pos)) ||
      solved.dmmReading?.fuseBlown);

  const loadComp = spec.variableLoadId
    ? components.find((c) => c.id === spec.variableLoadId)
    : undefined;

  const plotPoints = observations.map((row) => {
    let x = row.psuCh1V;
    if (spec.plotSpec.xKey === 'loadOhms') x = row.loadOhms ?? 0;
    else if (spec.plotSpec.xKey === 'wavelengthNm') {
      const m = WAVELENGTH_FILTERS.find((f) => f.label === row.wavelengthLabel);
      x = typeof m?.wavelengthNm === 'number' ? m.wavelengthNm : 0;
    }
    const y = spec.plotSpec.yKey === 'loadPowerMw' ? row.loadPowerMw ?? 0 : row.dmmValue;
    return { x, y, label: row.wavelengthLabel };
  });

  const handleAddFreestylePart = () => {
    const id = `${newKind === 'resistor' ? 'R' : newKind === 'zener' ? 'DZ' : 'D'}${components.length + 1}`;
    const comp: CircuitComponent =
      newKind === 'resistor'
        ? { id, kind: 'resistor', pins: [pinA.toUpperCase(), pinB.toUpperCase()], resistanceOhms: newOhms }
        : newKind === 'zener'
          ? { id, kind: 'zener', pins: [pinA.toUpperCase(), pinB.toUpperCase()], zenerVoltageV: 5.1, zenerResistanceOhms: 5 }
          : { id, kind: 'diode', pins: [pinA.toUpperCase(), pinB.toUpperCase()] };
    addComponent(comp);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {parallelAmmeterViolation && (
        <div
          className="mono"
          data-testid="parallel-ammeter-warning"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 10px',
            borderRadius: 4,
            border: '1px solid rgba(255,56,92,0.55)',
            background: 'rgba(255,56,92,0.12)',
            color: '#fca5a5',
            fontSize: 11,
          }}
        >
          <AlertTriangle size={15} />
          <span>
            Parallel Ammeter Rejected: Never place DMM in {dmm.mode} across a supply rail — wire ammeters strictly IN SERIES!
          </span>
        </div>
      )}

      {/* Variable Load Control (BEEE-03 / BEEE-04 / BEEE-09) */}
      {spec.variableLoadId && (
        <div
          style={{
            border: '1px solid var(--rule-soft)',
            borderRadius: 4,
            background: 'var(--bg-inset)',
            padding: '8px 10px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ fontSize: 11, color: '#60a5fa' }}>
              Load {spec.variableLoadId}:{' '}
              {loadComp && loadComp.kind === 'resistor' ? `${loadComp.resistanceOhms} Ω` : 'REMOVED (Open)'}
            </span>
            {loadComp && loadComp.kind === 'resistor' && (
              <input
                type="range"
                min={100}
                max={2200}
                step={20}
                data-testid="load-resistance-slider"
                value={loadComp.resistanceOhms}
                onChange={(e) => setVariableLoadOhms(Number(e.target.value))}
              />
            )}
          </div>
          <button
            type="button"
            className="btn mono"
            style={{ fontSize: 10.5, padding: '3px 8px' }}
            data-testid="toggle-load-btn"
            onClick={() => toggleComponentPresent(spec.variableLoadId!)}
          >
            {loadComp ? `Pull ${spec.variableLoadId} (Voc/Isc)` : `Re-seat ${spec.variableLoadId}`}
          </button>
        </div>
      )}

      {/* Guided Step Validation */}
      {mode === 'guided' && guidedProgress.length > 0 && (
        <div
          style={{
            border: '1px solid var(--rule-soft)',
            borderRadius: 4,
            padding: '8px 10px',
            background: 'var(--bg-inset)',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-mute)' }}>
            GUIDED WIRING CHECKLIST (Click 3D Breadboard Holes or Terminal Posts to Wire)
          </div>
          {guidedProgress.map((st, idx) => (
            <div
              key={st.id}
              data-testid={`guided-step-${st.id}`}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 6,
                fontSize: 11.5,
                color: st.completed ? 'var(--led-green)' : 'var(--ink)',
              }}
            >
              <ShieldCheck size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>
                  Step {idx + 1}: {st.title}
                </strong>
                <div style={{ fontSize: 10.5, color: 'var(--ink-dim)' }}>{st.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Freestyle Component Spawner */}
      {mode === 'freestyle' && (
        <div
          style={{
            border: '1px solid var(--rule-soft)',
            borderRadius: 4,
            padding: '8px 10px',
            background: 'var(--bg-inset)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
          }}
          data-testid="freestyle-builder"
        >
          <select
            className="exp-select"
            style={{ maxWidth: 110 }}
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as 'resistor' | 'zener' | 'diode')}
          >
            <option value="resistor">Resistor</option>
            <option value="zener">Zener 5.1V</option>
            <option value="diode">PN Diode</option>
          </select>
          {newKind === 'resistor' && (
            <input
              type="number"
              min={10}
              max={1000000}
              value={newOhms}
              onChange={(e) => setNewOhms(Number(e.target.value))}
              className="exp-select mono"
              style={{ width: 82 }}
            />
          )}
          <input
            value={pinA}
            onChange={(e) => setPinA(e.target.value)}
            className="exp-select mono"
            style={{ width: 64 }}
            placeholder="Pin A"
          />
          <input
            value={pinB}
            onChange={(e) => setPinB(e.target.value)}
            className="exp-select mono"
            style={{ width: 64 }}
            placeholder="Pin B"
          />
          <button
            type="button"
            className="btn btn-primary mono"
            style={{ padding: '4px 9px', fontSize: 11 }}
            data-testid="add-component-btn"
            onClick={handleAddFreestylePart}
          >
            <Plus size={12} /> Place on Board
          </button>
        </div>
      )}

      {/* Plot + Observation Table */}
      <PlotChart
        title={spec.plotSpec.title}
        xLabel={spec.plotSpec.xLabel}
        yLabel={spec.plotSpec.yLabel}
        points={plotPoints}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-mute)' }}>
          Observation Table ({observations.length} points)
        </span>
        {observations.length > 0 && (
          <button
            type="button"
            className="btn mono"
            style={{ padding: '2px 7px', fontSize: 10.5 }}
            onClick={clearObservations}
          >
            <Trash2 size={11} /> Clear
          </button>
        )}
      </div>

      {observations.length > 0 && (
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontFamily: 'var(--mono)',
            fontSize: 11,
          }}
          data-testid="observation-table"
        >
          <thead>
            <tr style={{ color: 'var(--ink-mute)', textAlign: 'left', borderBottom: '1px solid var(--rule)' }}>
              <th style={{ padding: '4px 6px' }}>#</th>
              <th style={{ padding: '4px 6px' }}>V_CH1</th>
              <th style={{ padding: '4px 6px' }}>V_CH2</th>
              <th style={{ padding: '4px 6px' }}>DMM</th>
              {spec.variableLoadId && <th style={{ padding: '4px 6px' }}>RL / PL</th>}
              {spec.benchType === 'optics' && <th style={{ padding: '4px 6px' }}>Filter</th>}
            </tr>
          </thead>
          <tbody>
            {observations.map((r, i) => (
              <tr key={r.id} style={{ borderBottom: '1px solid var(--rule-soft)' }}>
                <td style={{ padding: '4px 6px' }}>{i + 1}</td>
                <td style={{ padding: '4px 6px' }}>{r.psuCh1V.toFixed(2)}V</td>
                <td style={{ padding: '4px 6px' }}>{r.psuCh2V.toFixed(2)}V</td>
                <td style={{ padding: '4px 6px', color: 'var(--trace)' }}>
                  {r.dmmValue.toFixed(2)} {r.dmmUnit}
                </td>
                {spec.variableLoadId && (
                  <td style={{ padding: '4px 6px' }}>
                    {r.loadOhms ?? '--'}Ω / {r.loadPowerMw?.toFixed(2) ?? '--'}mW
                  </td>
                )}
                {spec.benchType === 'optics' && (
                  <td style={{ padding: '4px 6px' }}>{r.wavelengthLabel}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
