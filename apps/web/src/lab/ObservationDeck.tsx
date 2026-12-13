import { Download, Printer, Trash2 } from 'lucide-react';
import { WAVELENGTH_FILTERS } from '../data/experiments.js';
import { useLab } from '../store/labStore.js';
import { buildObservationsCsv, downloadTextFile } from './exportUtils.js';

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
  const H = 160;
  const padL = 44;
  const padR = 14;
  const padT = 18;
  const padB = 28;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs, minX + 1) : 10;
  const minY = ys.length ? Math.min(0, ...ys) : 0;
  const rawMaxY = ys.length ? Math.max(0, ...ys) : 10;
  const maxY = rawMaxY - minY < 1e-6 ? minY + 1 : rawMaxY;

  const mapX = (x: number) =>
    padL + ((x - minX) / Math.max(1e-6, maxX - minX)) * (W - padL - padR);
  const mapY = (y: number) =>
    H - padB - ((y - minY) / Math.max(1e-6, maxY - minY)) * (H - padT - padB);

  const sorted = [...points].sort((a, b) => a.x - b.x);
  const polyPoints = sorted.map((p) => `${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`).join(' ');

  return (
    <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }}>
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
  const { spec, observations, clearObservations } = useLab();

  const plotPoints = observations.map((row) => {
    let x = row.psuCh1V;
    if (spec.plotSpec.xKey === 'loadOhms') x = row.loadOhms ?? 0;
    else if (spec.plotSpec.xKey === 'frequencyHz') x = row.frequencyHz ?? 0;
    else if (spec.plotSpec.xKey === 'irradiance') x = row.irradianceMwCm2 ?? 0;
    else if (spec.plotSpec.xKey === 'wavelengthNm') {
      if (spec.benchType === 'optics_planck') {
        x = row.psuCh1V;
      } else {
        const m = WAVELENGTH_FILTERS.find((f) => f.label === row.wavelengthLabel);
        x = typeof m?.wavelengthNm === 'number' ? m.wavelengthNm : 0;
      }
    }
    const y = spec.plotSpec.yKey === 'loadPowerMw' ? row.loadPowerMw ?? 0 : row.dmmValue;
    return { x, y, label: row.wavelengthLabel };
  });

  const handleExportCsv = () => {
    if (observations.length === 0) return;
    const csv = buildObservationsCsv(spec, observations);
    const safeId = spec.id.replace(/[^A-Za-z0-9_-]/g, '_');
    downloadTextFile(`${safeId}_observations.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handlePrintSheet = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <PlotChart
        title={spec.plotSpec.title}
        xLabel={spec.plotSpec.xLabel}
        yLabel={spec.plotSpec.yLabel}
        points={plotPoints}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-mute)' }}>
          Observation Table ({observations.length} points)
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            className="btn mono"
            data-testid="export-csv-btn"
            style={{ padding: '2px 7px', fontSize: 10.5, opacity: observations.length === 0 ? 0.45 : 1 }}
            disabled={observations.length === 0}
            onClick={handleExportCsv}
          >
            <Download size={11} /> Export CSV
          </button>
          <button
            type="button"
            className="btn mono"
            data-testid="print-sheet-btn"
            style={{ padding: '2px 7px', fontSize: 10.5 }}
            onClick={handlePrintSheet}
          >
            <Printer size={11} /> Print Sheet
          </button>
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
      </div>

      {observations.length === 0 ? (
        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-mute)' }}>
          Click &quot;Record Reading&quot; at the top right of this deck after adjusting voltages, filters, or load R_L.
        </div>
      ) : (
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
              <th style={{ padding: '4px 6px' }}>
                {spec.benchType === 'ac_rlc'
                  ? 'Freq (Hz)'
                  : spec.benchType === 'optics_planck'
                    ? 'Freq (10¹⁴Hz)'
                    : spec.benchType.startsWith('optics_') ||
                        spec.benchType.startsWith('sensor_') ||
                        spec.benchType.startsWith('em_') ||
                        spec.benchType.startsWith('mech_') ||
                        spec.benchType === 'three_phase' ||
                        spec.benchType === 'transformer' ||
                        spec.benchType === 'dc_machine'
                      ? 'Input'
                      : 'V_CH1'}
              </th>
              {(spec.benchType === 'optics' || spec.benchType === 'breadboard') && (
                <th style={{ padding: '4px 6px' }}>V_CH2</th>
              )}
              <th style={{ padding: '4px 6px' }}>Reading</th>
              {spec.variableLoadId && <th style={{ padding: '4px 6px' }}>RL / PL</th>}
              {(spec.benchType.startsWith('optics') ||
                spec.benchType.startsWith('sensor_') ||
                spec.benchType.startsWith('em_') ||
                spec.benchType.startsWith('mech_')) && <th style={{ padding: '4px 6px' }}>Condition</th>}
            </tr>
          </thead>
          <tbody>
            {observations.map((r, i) => (
              <tr key={r.id} style={{ borderBottom: '1px solid var(--rule-soft)' }}>
                <td style={{ padding: '4px 6px' }}>{i + 1}</td>
                <td style={{ padding: '4px 6px' }}>
                  {spec.benchType === 'ac_rlc'
                    ? `${r.frequencyHz ?? 0}Hz`
                    : spec.benchType.startsWith('optics_') ||
                        spec.benchType.startsWith('sensor_') ||
                        spec.benchType.startsWith('em_') ||
                        spec.benchType.startsWith('mech_')
                      ? r.psuCh1V.toFixed(2)
                      : `${r.psuCh1V.toFixed(2)}V`}
                </td>
                {(spec.benchType === 'optics' || spec.benchType === 'breadboard') && (
                  <td style={{ padding: '4px 6px' }}>{r.psuCh2V.toFixed(2)}V</td>
                )}
                <td style={{ padding: '4px 6px', color: 'var(--trace)' }}>
                  {r.dmmValue.toFixed(2)} {r.dmmUnit}
                </td>
                {spec.variableLoadId && (
                  <td style={{ padding: '4px 6px' }}>
                    {r.loadOhms ?? '--'}Ω / {r.loadPowerMw?.toFixed(2) ?? '--'}mW
                  </td>
                )}
                {(spec.benchType.startsWith('optics') ||
                  spec.benchType.startsWith('sensor_') ||
                  spec.benchType.startsWith('em_') ||
                  spec.benchType.startsWith('mech_')) && (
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
