import { ExternalLink, ShieldCheck } from 'lucide-react';
import {
  EXPERIMENT_ORDER,
  EXPERIMENTS,
  type ExperimentId,
  type LabMode,
} from './data/experiments.js';
import { BenchViewport } from './scene/BenchViewport.js';
import { LabProvider, useLab } from './store/labStore.js';

const MODES: Array<{ id: LabMode; label: string }> = [
  { id: 'guided', label: 'Guided' },
  { id: 'assisted', label: 'Assisted' },
  { id: 'freestyle', label: 'Freestyle' },
];

function formatCompact(val: number, unit: string, fallback = '--'): string {
  if (!Number.isFinite(val)) return fallback;
  return `${val.toFixed(2)} ${unit}`;
}

function WorkbenchInner() {
  const {
    experimentId,
    spec,
    mode,
    psu,
    dmm,
    optics,
    wires,
    components,
    observations,
    solved,
    guidedProgress,
    topologyMatchesTarget,
    selectExperiment,
    setMode,
    updatePsuChannel,
    updateDmm,
    installFilterLens,
    removeFilterLens,
    recordObservation,
  } = useLab();

  const dmmText = solved.dmmReading
    ? solved.dmmReading.fuseBlown
      ? 'FUSE BLOWN'
      : solved.dmmReading.mode === 'OFF'
        ? 'OFF'
        : formatCompact(solved.dmmReading.value, solved.dmmReading.unit)
    : '--';

  const ch1Text = !psu.ch1.powerOn
    ? 'CH1 OFF'
    : solved.ch1State?.fuseBlown
      ? 'CH1 FUSE!'
      : `${(solved.ch1State?.terminalVoltageV ?? psu.ch1.coarseV + psu.ch1.fineV).toFixed(2)} V · ${(
          Math.abs(solved.ch1State?.outputCurrentA ?? 0) * 1000
        ).toFixed(2)} mA (${solved.ch1State?.mode ?? 'CV'})`;

  const hasErrors =
    solved.solution.diagnostics.some((d) => d.severity === 'error') ||
    psu.ch1.fuseBlown ||
    psu.ch2.fuseBlown ||
    dmm.fuseBlown;
  const hasWarnings = solved.solution.diagnostics.some((d) => d.severity === 'warning');

  return (
    <div className="workbench-shell" data-testid="workbench-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark">
            <span>TECHNE</span>
            <span className="brand-greek">τέχνη</span>
          </div>

          <select
            className="exp-select"
            aria-label="Select Practical Experiment"
            data-testid="experiment-select"
            value={experimentId}
            onChange={(e) => selectExperiment(e.target.value as ExperimentId)}
          >
            {EXPERIMENT_ORDER.map((id) => (
              <option key={id} value={id}>
                {EXPERIMENTS[id].title}
              </option>
            ))}
          </select>

          <div className="seg-group" role="tablist" aria-label="Bench Mode">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                data-testid={`mode-${m.id}`}
                className={`seg-btn ${mode === m.id ? 'active' : ''}`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="toolbar-actions">
          <a
            className="yt-link"
            href={spec.videoUrl}
            target="_blank"
            rel="noreferrer"
            title={spec.videoTitle}
            data-testid="reference-video-link"
          >
            <ExternalLink size={13} />
            Lab Demo Video
          </a>
        </div>
      </header>

      <main className="stage-grid">
        <BenchViewport />

        <aside className="twin-deck" aria-label="2D Schematic and Observation Deck">
          <section className="deck-section">
            <div className="section-header">
              <span className="section-title">2D Schematic Twin</span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>
                {`${solved.netlist.stats.activeNetCount} nets · ${components.length} parts · ${wires.length} wires`}
              </span>
            </div>
            <div className="section-body">
              <div
                style={{
                  border: '1px solid var(--rule-soft)',
                  borderRadius: 4,
                  background: 'var(--bg-inset)',
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--trace)' }}>
                  {spec.manualTitle ?? spec.title}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-dim)' }}>{spec.formulaNote}</div>
                <div
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    color: 'var(--ink)',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 8,
                    paddingTop: 4,
                    borderTop: '1px solid var(--rule-soft)',
                  }}
                >
                  <div>
                    <div style={{ color: 'var(--ink-mute)', fontSize: 10 }}>PHY 8240D CH1</div>
                    <div style={{ color: 'var(--led-green)' }} data-testid="readout-psu-ch1">
                      {ch1Text}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--ink-mute)', fontSize: 10 }}>DMM ({dmm.mode})</div>
                    <div
                      style={{ color: dmm.fuseBlown ? 'var(--fault)' : 'var(--trace)' }}
                      data-testid="readout-dmm"
                    >
                      {dmmText}
                    </div>
                  </div>
                </div>
                {mode === 'guided' && guidedProgress.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--rule-soft)', paddingTop: 8 }}>
                    {guidedProgress.map((st) => (
                      <div
                        key={st.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 11.5,
                          color: st.completed ? 'var(--led-green)' : 'var(--ink-dim)',
                        }}
                      >
                        <ShieldCheck size={13} />
                        <span>{st.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="deck-section">
            <div className="section-header">
              <span className="section-title">Instrument Quick Control & Readings</span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={recordObservation}
                data-testid="record-reading-btn"
              >
                Record Reading ({observations.length})
              </button>
            </div>
            <div className="section-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <label className="mono" style={{ fontSize: 11.5, color: 'var(--ink-dim)' }}>
                  CH1 (V): {(psu.ch1.coarseV + psu.ch1.fineV).toFixed(2)}
                </label>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={0.5}
                  value={psu.ch1.coarseV + psu.ch1.fineV}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updatePsuChannel('ch1', { coarseV: Math.floor(v), fineV: Number((v % 1).toFixed(2)) });
                  }}
                />
                <select
                  className="exp-select"
                  style={{ maxWidth: 130 }}
                  value={dmm.mode}
                  onChange={(e) => updateDmm({ mode: e.target.value as typeof dmm.mode })}
                >
                  <option value="DC_VOLTS">DMM V⎓</option>
                  <option value="DC_UA">DMM μA</option>
                  <option value="DC_MA">DMM mA</option>
                  <option value="DC_10A">DMM 10A</option>
                  <option value="OHMS">DMM Ω</option>
                  <option value="OFF">DMM OFF</option>
                </select>
                {spec.benchType === 'optics' && (
                  <>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => installFilterLens('470')}
                    >
                      470nm Blue
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => installFilterLens('635')}
                    >
                      635nm Red
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => installFilterLens('dark')}
                    >
                      Dark Cap
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={removeFilterLens}
                    >
                      Bare ({optics.lensInstalled ? optics.filterId : 'Open'})
                    </button>
                  </>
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
                >
                  <thead>
                    <tr style={{ color: 'var(--ink-mute)', textAlign: 'left', borderBottom: '1px solid var(--rule)' }}>
                      <th style={{ padding: '4px 6px' }}>#</th>
                      <th style={{ padding: '4px 6px' }}>CH1 (V)</th>
                      <th style={{ padding: '4px 6px' }}>DMM</th>
                      <th style={{ padding: '4px 6px' }}>Lens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {observations.map((r, i) => (
                      <tr key={r.id} style={{ borderBottom: '1px solid var(--rule-soft)' }}>
                        <td style={{ padding: '4px 6px' }}>{i + 1}</td>
                        <td style={{ padding: '4px 6px' }}>{r.psuCh1V.toFixed(2)}</td>
                        <td style={{ padding: '4px 6px', color: 'var(--trace)' }}>
                          {r.dmmValue.toFixed(2)} {r.dmmUnit}
                        </td>
                        <td style={{ padding: '4px 6px' }}>{r.wavelengthLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </aside>
      </main>

      <footer className="statusbar">
        <div className="status-left">
          <span className="status-badge">
            <span className={`dot ${hasErrors ? 'err' : hasWarnings ? 'warn' : ''}`} />
            {solved.solution.converged ? 'MNA CONVERGED' : 'SOLVER FAILED'}
          </span>
          <span>NR iters: {solved.solution.nrIterations}</span>
          <span>Solve: {solved.solveMs.toFixed(1)} ms</span>
          <span>KCL residual: {solved.solution.kclMaxResidualA.toExponential(1)} A</span>
        </div>
        <div className="status-right">
          <span>
            Topology: {topologyMatchesTarget ? 'VERIFIED' : 'WIRING IN PROGRESS'}
          </span>
          <span>@techne/engine</span>
        </div>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <LabProvider>
      <WorkbenchInner />
    </LabProvider>
  );
}
export default App;
