import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  EXPERIMENT_ORDER,
  EXPERIMENTS,
  WAVELENGTH_FILTERS,
  type ExperimentId,
  type LabMode,
} from './data/experiments.js';
import { DigitalMultimeter } from './instruments/DigitalMultimeter.js';
import { PhysitechPHY8240D } from './instruments/PhysitechPHY8240D.js';
import { ObservationDeck } from './lab/ObservationDeck.js';
import { BenchViewport } from './scene/BenchViewport.js';
import { SchematicSync } from './schematic/SchematicSync.js';
import { LabProvider, useLab } from './store/labStore.js';

const MODES: Array<{ id: LabMode; label: string }> = [
  { id: 'guided', label: 'Guided' },
  { id: 'assisted', label: 'Assisted' },
  { id: 'freestyle', label: 'Freestyle' },
];

type DeckTab = 'instruments' | 'observations' | 'guide';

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
    topologyMatchesTarget,
    selectExperiment,
    setMode,
    updateOptics,
    installFilterLens,
    removeFilterLens,
    recordObservation,
    removeWire,
  } = useLab();

  const [deckTab, setDeckTab] = useState<DeckTab>('instruments');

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

        <aside className="twin-deck" aria-label="2D Schematic and Instruments Deck">
          <section className="deck-section">
            <div className="section-header">
              <span className="section-title">2D Schematic Twin</span>
              <div className="mono" style={{ fontSize: 11, display: 'flex', gap: 10 }}>
                <span style={{ color: 'var(--led-green)' }} data-testid="readout-psu-ch1">
                  {ch1Text}
                </span>
                <span
                  style={{ color: dmm.fuseBlown ? 'var(--fault)' : 'var(--trace)' }}
                  data-testid="readout-dmm"
                >
                  {dmmText}
                </span>
              </div>
            </div>

            <div className="section-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <SchematicSync />

              <div
                className="mono"
                style={{
                  fontSize: 11,
                  color: 'var(--ink-dim)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <span>{spec.formulaNote}</span>
                <span>
                  {solved.netlist.stats.activeNetCount} nets · {components.length} parts · {wires.length} wires
                </span>
              </div>

              {spec.benchType === 'optics' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {WAVELENGTH_FILTERS.map((f) => {
                      const active = optics.lensInstalled && optics.filterId === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          className="btn mono"
                          data-testid={`filter-${f.id}`}
                          style={{
                            padding: '3px 7px',
                            fontSize: 10.5,
                            borderColor: active ? f.colorHex : 'var(--rule)',
                            background: active ? 'rgba(255,255,255,0.08)' : 'var(--bg-elevated)',
                          }}
                          onClick={() => installFilterLens(f.id)}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              background: f.colorHex,
                            }}
                          />
                          {f.id === 'dark' ? 'Dark Cap' : `${f.id}nm`}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className="btn mono"
                      data-testid="filter-remove"
                      style={{
                        padding: '3px 7px',
                        fontSize: 10.5,
                        borderColor: !optics.lensInstalled ? 'var(--trace)' : 'var(--rule)',
                      }}
                      onClick={removeFilterLens}
                    >
                      Remove Lens
                    </button>
                  </div>

                  <div
                    className="mono"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 10,
                      fontSize: 10.5,
                      color: 'var(--ink-dim)',
                    }}
                  >
                    <button
                      type="button"
                      className="btn mono"
                      data-testid="lamp-toggle-btn"
                      style={{
                        padding: '2px 7px',
                        fontSize: 10,
                        color: optics.lampOn ? '#fde047' : 'var(--ink-mute)',
                      }}
                      onClick={() => updateOptics({ lampOn: !optics.lampOn })}
                    >
                      Lamp {optics.lampOn ? 'ON' : 'OFF'}
                    </button>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span>Intensity {optics.irradianceMwCm2} mW/cm²</span>
                      <input
                        type="range"
                        min={2}
                        max={30}
                        step={1}
                        data-testid="optics-intensity-slider"
                        value={optics.irradianceMwCm2}
                        onChange={(e) => updateOptics({ irradianceMwCm2: Number(e.target.value) })}
                      />
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span>Dist {optics.distanceCm} cm</span>
                      <input
                        type="range"
                        min={8}
                        max={35}
                        step={1}
                        data-testid="optics-distance-slider"
                        value={optics.distanceCm}
                        onChange={(e) => updateOptics({ distanceCm: Number(e.target.value) })}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="deck-section">
            <div className="section-header" style={{ gap: 8 }}>
              <div className="seg-group" role="tablist" aria-label="Bench Instrument Panel">
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckTab === 'instruments'}
                  className={`seg-btn ${deckTab === 'instruments' ? 'active' : ''}`}
                  data-testid="tab-instruments"
                  onClick={() => setDeckTab('instruments')}
                >
                  PHY 8240D & DMM
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckTab === 'observations'}
                  className={`seg-btn ${deckTab === 'observations' ? 'active' : ''}`}
                  data-testid="tab-observations"
                  onClick={() => setDeckTab('observations')}
                >
                  Lab Deck & Plot ({observations.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckTab === 'guide'}
                  className={`seg-btn ${deckTab === 'guide' ? 'active' : ''}`}
                  data-testid="tab-guide"
                  onClick={() => setDeckTab('guide')}
                >
                  Wires & Faults
                </button>
              </div>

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
              {deckTab === 'instruments' && (
                <>
                  <PhysitechPHY8240D />
                  <DigitalMultimeter />
                </>
              )}

              {deckTab === 'observations' && <ObservationDeck />}

              {deckTab === 'guide' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {solved.solution.diagnostics.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {solved.solution.diagnostics.map((d, idx) => (
                        <div
                          key={`${d.code}-${idx}`}
                          className="mono"
                          data-testid={`diag-${d.code}`}
                          style={{
                            fontSize: 11,
                            padding: '5px 8px',
                            borderRadius: 4,
                            border: '1px solid rgba(255,56,92,0.35)',
                            background: 'rgba(255,56,92,0.1)',
                            color: d.severity === 'error' ? '#fca5a5' : '#fde68a',
                          }}
                        >
                          [{d.code}] {d.message}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mono" style={{ fontSize: 11, color: 'var(--ink-mute)' }}>
                    Active Patch Wires ({wires.length}) — click here or on the 3D cable to disconnect:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {wires.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        className="btn mono"
                        style={{ fontSize: 10.5, padding: '3px 7px' }}
                        data-testid={`remove-wire-${w.id}`}
                        onClick={() => removeWire(w.id)}
                      >
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: w.color ?? '#3fe4ff' }} />
                        {w.from} → {w.to} ×
                      </button>
                    ))}
                  </div>
                </div>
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
