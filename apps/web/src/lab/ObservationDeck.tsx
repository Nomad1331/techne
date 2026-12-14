import { Download, Printer, Trash2 } from 'lucide-react';
import { solveDiffractionGrating, solveOpticalFibreNA } from '@techne/engine';
import { WAVELENGTH_FILTERS, type OpticsLaserConfig } from '../data/experiments.js';
import { useLab, type ObservationRow } from '../store/labStore.js';
import { buildObservationsCsv, downloadTextFile } from './exportUtils.js';

function laserColorHex(nm: number): string {
  if (nm < 450) return '#8b5cf6';
  if (nm < 560) return '#22c55e';
  return '#ef4444';
}

function DiffractionScreenRecordStrip({
  laser,
  observations,
}: {
  laser: OpticsLaserConfig;
  observations: ObservationRow[];
}) {
  const halfCm = 22;
  const W = 390;
  const H = 148;
  const padX = 20;
  const mapScreenX = (yCm: number) => W / 2 + (yCm / halfCm) * (W / 2 - padX);

  const liveDiff = solveDiffractionGrating({
    wavelengthNm: laser.wavelengthNm,
    linesPerMm: laser.linesPerMm,
    screenDistanceCm: laser.screenDistanceCm,
    screenHalfWidthCm: halfCm,
  });
  const liveOnScreen = liveDiff.orders.filter((o) => o.onScreen);
  const offScreenOrders = liveDiff.orders.filter((o) => !o.onScreen && o.orderM > 0);
  const beamHex = laserColorHex(laser.wavelengthNm);

  return (
    <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }} data-testid="diffraction-screen-record">
      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', marginBottom: 4, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
        <span>Printed Laser Screen Strip (Screen Range ±{halfCm} cm)</span>
        <span style={{ color: beamHex }}>
          D = {laser.screenDistanceCm} cm · {laser.linesPerMm} l/mm{offScreenOrders.length > 0 ? ` · m≥${offScreenOrders[0].orderM} off screen` : ''}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: 'block', background: '#0d131c', borderRadius: 3 }}>
        {/* Calibrated Screen Ruled Scale */}
        <line x1={padX} y1={52} x2={W - padX} y2={52} stroke="rgba(148,163,184,0.35)" strokeWidth={1} />
        {[-20, -15, -10, -5, 0, 5, 10, 15, 20].map((cm) => {
          const tx = mapScreenX(cm);
          const maj = cm % 10 === 0;
          return (
            <g key={cm}>
              <line x1={tx} y1={46} x2={tx} y2={maj ? 62 : 57} stroke="#64748b" strokeWidth={maj ? 1.2 : 0.8} />
              {maj && (
                <text x={tx} y={73} textAnchor="middle" fill="#94a3b8" fontSize={8} fontFamily="IBM Plex Mono, monospace">
                  {cm}cm
                </text>
              )}
            </g>
          );
        })}
        {/* Live Laser Spots Printed on Screen — m=0 Prominent Central Bright Fringe */}
        {liveOnScreen.map((o) => {
          const sx = mapScreenX(o.screenYCm);
          const isZero = o.orderM === 0;
          return (
            <g key={o.orderM}>
              {isZero && <circle cx={sx} cy={34} r={13} fill={beamHex} fillOpacity={0.28} />}
              <circle
                cx={sx}
                cy={34}
                r={isZero ? 7.5 : 4.2}
                fill={isZero ? '#ffffff' : beamHex}
                stroke={beamHex}
                strokeWidth={isZero ? 2.6 : 1}
              />
              <text x={sx} y={14} textAnchor="middle" fill={isZero ? '#f8fafc' : beamHex} fontSize={7.8} fontFamily="IBM Plex Mono, monospace" fontWeight={isZero ? '700' : '500'}>
                {isZero ? 'm=0 CENTRAL' : `m=${o.orderM > 0 ? `+${o.orderM}` : o.orderM}`}
              </text>
            </g>
          );
        })}

        {/* Captured Screen Strips Stack solved via exact non-paraxial grating equation per captured row */}
        {observations.slice(-3).map((row, idx) => {
          const ry = 92 + idx * 18;
          const distCm = row.psuCh1V;
          const nmMatch = row.wavelengthLabel.match(/([\d.]+)\s*nm/i);
          const lpmMatch = row.wavelengthLabel.match(/(\d+)\s*l\/mm/i);
          const rowNm = nmMatch ? Number(nmMatch[1]) : laser.wavelengthNm;
          const rowLpm = lpmMatch ? Number(lpmMatch[1]) : laser.linesPerMm;
          const rowColor = laserColorHex(rowNm);
          const rowDiff = solveDiffractionGrating({
            wavelengthNm: rowNm,
            linesPerMm: rowLpm,
            screenDistanceCm: distCm,
            screenHalfWidthCm: halfCm,
          });
          const rowVisible = rowDiff.orders.filter((o) => o.onScreen);
          return (
            <g key={row.id}>
              <line x1={padX} y1={ry} x2={W - padX} y2={ry} stroke="rgba(255,255,255,0.16)" strokeWidth={1} />
              <text x={padX} y={ry - 3} fill="#94a3b8" fontSize={7.2} fontFamily="IBM Plex Mono, monospace">
                #{observations.length - Math.min(3, observations.length) + idx + 1} D={distCm}cm · {rowNm}nm · {rowLpm}l/mm ({rowVisible.length} spots)
              </text>
              {rowVisible.map((o) => (
                <circle
                  key={o.orderM}
                  cx={mapScreenX(o.screenYCm)}
                  cy={ry}
                  r={o.orderM === 0 ? 4.5 : 2.8}
                  fill={o.orderM === 0 ? '#ffffff' : rowColor}
                  stroke={rowColor}
                  strokeWidth={o.orderM === 0 ? 1.5 : 0}
                />
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function FibreGraphPaperSheet({
  laser,
  observations,
}: {
  laser: OpticsLaserConfig;
  observations: ObservationRow[];
}) {
  const halfMm = 35;
  const W = 236;
  const H = 204;
  const gridHalfPx = 82;
  const cx = 124;
  const cy = 96;
  const pxPerMm = gridHalfPx / halfMm;
  const fibre = solveOpticalFibreNA({
    n1Core: laser.n1Core,
    n2Cladding: laser.n2Cladding,
    screenDistanceMm: laser.fibreScreenMm,
  });
  const liveRadPx = Math.min(gridHalfPx, (fibre.spotDiameterMm / 2) * pxPerMm);
  const beamHex = laserColorHex(laser.wavelengthNm);

  return (
    <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 8 }} data-testid="fibre-graph-paper">
      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', marginBottom: 4, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
        <span>1mm / 1cm Graph Paper Trace Sheet (±{halfMm} mm)</span>
        <span style={{ color: '#22e56b' }}>
          L={laser.fibreScreenMm}mm · W={fibre.spotDiameterMm.toFixed(1)}mm · NA={fibre.measuredNA.toFixed(4)} ({observations.length} traced)
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', background: '#f2f7f2', borderRadius: 3, padding: '4px 0' }}>
        <svg viewBox={`0 0 ${W} ${H}`} width={250} height={212} style={{ display: 'block' }}>
          {/* Authentic 1mm minor & 1cm major engineering graph grid */}
          {Array.from({ length: halfMm * 2 + 1 }).map((_, idx) => {
            const mm = -halfMm + idx;
            const isCm = mm % 10 === 0;
            const is5 = mm % 5 === 0;
            const stroke = isCm ? '#15803d' : is5 ? '#65b884' : '#c6e6cf';
            const sw = isCm ? 1.15 : is5 ? 0.65 : 0.4;
            const gx = cx + mm * pxPerMm;
            const gy = cy + mm * pxPerMm;
            return (
              <g key={mm}>
                <line x1={gx} y1={cy - gridHalfPx} x2={gx} y2={cy + gridHalfPx} stroke={stroke} strokeWidth={sw} />
                <line x1={cx - gridHalfPx} y1={gy} x2={cx + gridHalfPx} y2={gy} stroke={stroke} strokeWidth={sw} />
                {isCm && (
                  <>
                    <text x={gx} y={cy + gridHalfPx + 11} textAnchor="middle" fill="#14532d" fontSize={7.2} fontFamily="IBM Plex Mono, monospace">
                      {mm}
                    </text>
                    <text x={cx - gridHalfPx - 4} y={gy + 2.5} textAnchor="end" fill="#14532d" fontSize={7.2} fontFamily="IBM Plex Mono, monospace">
                      {-mm}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {/* Previously traced circle footprints on the graph paper */}
          {observations.map((row) => {
            const radPx = Math.min(gridHalfPx, (row.dmmValue / 2) * pxPerMm);
            return (
              <circle
                key={row.id}
                cx={cx}
                cy={cy}
                r={radPx}
                fill="none"
                stroke="#0f172a"
                strokeWidth={1.15}
                strokeDasharray="3 2"
              />
            );
          })}

          {/* Live Glowing Acceptance Spot + Diameter Caliper Line W */}
          <circle cx={cx} cy={cy} r={liveRadPx} fill={beamHex} fillOpacity={0.28} stroke={beamHex} strokeWidth={2.2} />
          <line x1={cx - liveRadPx} y1={cy} x2={cx + liveRadPx} y2={cy} stroke="#0f172a" strokeWidth={1.3} />
          <circle cx={cx} cy={cy} r={2.2} fill="#0f172a" />
          <text x={cx} y={H - 3} textAnchor="middle" fill="#0f172a" fontSize={7.8} fontWeight="700" fontFamily="IBM Plex Mono, monospace">
            Diameter W = {fibre.spotDiameterMm.toFixed(1)} mm (X, Y in mm)
          </text>
        </svg>
      </div>
    </div>
  );
}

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
  const { spec, laser, mechRestitution, observations, clearObservations } = useLab();

  const plotTitle =
    spec.benchType === 'mech_restitution' && mechRestitution.mode === 'collision'
      ? 'Post-Impact Velocity v₂ vs Initial Velocity u₁'
      : spec.plotSpec.title;
  const plotXLabel =
    spec.benchType === 'mech_restitution' && mechRestitution.mode === 'collision'
      ? 'Initial Left Sphere Speed u₁ (m/s)'
      : spec.plotSpec.xLabel;
  const plotYLabel =
    spec.benchType === 'mech_restitution' && mechRestitution.mode === 'collision'
      ? 'Right Sphere Post-Impact Speed v₂ (m/s)'
      : spec.plotSpec.yLabel;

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
      {spec.benchType === 'optics_laser' && laser.mode === 'diffraction' ? (
        <DiffractionScreenRecordStrip laser={laser} observations={observations} />
      ) : spec.benchType === 'optics_laser' && laser.mode === 'fibre' ? (
        <FibreGraphPaperSheet laser={laser} observations={observations} />
      ) : (
        <PlotChart
          title={plotTitle}
          xLabel={plotXLabel}
          yLabel={plotYLabel}
          points={plotPoints}
        />
      )}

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
