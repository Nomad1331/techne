import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
} from 'react';
import {
  solveBeamReactions,
  solveDirectCollision,
  solveJibCrane,
  type BeamLoadInput,
} from '@techne/engine';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Presentation,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  WAVELENGTH_FILTERS,
  type ExperimentId,
  type LabMode,
} from './data/experiments.js';
import { AcRlcBenchPanel } from './instruments/AcRlcBenchPanel.js';
import { CrossCheckPanel } from './instruments/CrossCheckPanel.js';
import { DcMachineBenchPanel } from './instruments/DcMachineBenchPanel.js';
import { LaserFibrePanel } from './instruments/LaserFibrePanel.js';
import { CodeMechanicsPanel } from './instruments/CodeMechanicsPanel.js';
import { MechanicsLabPanel } from './instruments/MechanicsLabPanel.js';
import { RobotKinematicsPanel } from './instruments/RobotKinematicsPanel.js';
import { OpticsMicroscopePanel } from './instruments/OpticsMicroscopePanel.js';
import { PlanckPhotocellPanel } from './instruments/PlanckPhotocellPanel.js';
import { ElectronScopePanel } from './instruments/ElectronScopePanel.js';
import { HallEffectPanel } from './instruments/HallEffectPanel.js';
import { Pt100Panel } from './instruments/Pt100Panel.js';
import { UltrasonicPanel } from './instruments/UltrasonicPanel.js';
import { DigitalMultimeter } from './instruments/DigitalMultimeter.js';
import { PhysitechPHY8240D } from './instruments/PhysitechPHY8240D.js';
import { ResistorCodeLab } from './instruments/ResistorCodeLab.js';
import { SignalScopeRack } from './instruments/SignalScopeRack.js';
import { ThreePhaseBenchPanel } from './instruments/ThreePhaseBenchPanel.js';
import { TransformerBenchPanel } from './instruments/TransformerBenchPanel.js';
import { ObservationDeck } from './lab/ObservationDeck.js';
import {
  downloadTextFile,
  SAMPLE_COMMUNITY_EXPERIMENT_JSON,
} from './lab/exportUtils.js';
import { BenchViewport } from './scene/BenchViewport.js';
import { SchematicSync } from './schematic/SchematicSync.js';
import { LabProvider, useLab } from './store/labStore.js';

const MODES: Array<{ id: LabMode; label: string }> = [
  { id: 'guided', label: 'Guided' },
  { id: 'assisted', label: 'Assisted' },
  { id: 'freestyle', label: 'Freestyle' },
];

type DeckTab = 'controls' | 'wires' | 'observations';

function formatCompact(val: number, unit: string, fallback = '--'): string {
  if (!Number.isFinite(val)) return fallback;
  return `${val.toFixed(2)} ${unit}`;
}

function WorkbenchInner() {
  const {
    experimentId,
    spec,
    specs,
    experimentOrder,
    presenterMode,
    mode,
    psu,
    dmm,
    optics,
    acRlc,
    threePhase,
    transformer,
    dcMachine,
    wires,
    components,
    observations,
    solved,
    solvedAcRlc,
    solvedThreePhase,
    solvedTransformer,
    solvedDcMachine,
    microscope,
    laser,
    planck,
    pt100,
    hall,
    ultrasonic,
    electronScope,
    mechBeam,
    mechBellCrank,
    mechFriction,
    mechJibCrane,
    mechRestitution,
    mechRobot,
    resetCount,
    guidedProgress,
    topologyMatchesTarget,
    selectExperiment,
    setMode,
    updateOptics,
    installFilterLens,
    removeFilterLens,
    setVariableLoadOhms,
    toggleComponentPresent,
    removeWire,
    recordObservation,
    togglePresenterMode,
    importCommunityExperiment,
    exportCurrentExperimentJson,
    buildShareUrl,
    shareHashError,
    clearShareHashError,
  } = useLab();

  const [deckTab, setDeckTab] = useState<DeckTab>('controls');
  const [expandCh2, setExpandCh2] = useState<boolean>(false);
  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);
  const [importDraftJson, setImportDraftJson] = useState<string>(SAMPLE_COMMUNITY_EXPERIMENT_JSON);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [copiedShare, setCopiedShare] = useState<boolean>(false);

  const recordDisabled = useMemo(() => {
    if (spec.benchType === 'mech_jib_crane') return !solveJibCrane(mechJibCrane).valid;
    if (spec.benchType === 'mech_beam') {
      const isCant = mechBeam.supportStyle === 'cantilever';
      const supports = isCant
        ? [{ id: 'W', kind: 'fixed' as const, xM: 0 }]
        : [
            { id: 'A', kind: 'hinge' as const, xM: mechBeam.supportAXM },
            { id: 'B', kind: 'roller' as const, xM: mechBeam.supportBXM },
          ];
      const loads: BeamLoadInput[] = mechBeam.pointLoads.map((p) => ({
        id: p.id,
        kind: 'point',
        magnitudeN: p.magnitudeN,
        xM: p.xM,
        angleDeg: p.angleDeg,
      }));
      if (mechBeam.udlEnabled) {
        loads.push({
          kind: 'distributed',
          startXM: mechBeam.udlStartM,
          endXM: mechBeam.udlEndM,
          startIntensityNpm: mechBeam.udlStartNpm,
          endIntensityNpm: mechBeam.udlEndNpm,
        });
      }
      if (Math.abs(mechBeam.appliedMomentNm) > 1e-6) {
        loads.push({ kind: 'moment', momentNm: mechBeam.appliedMomentNm, xM: mechBeam.appliedMomentXM });
      }
      return !solveBeamReactions(mechBeam.lengthM, supports, loads).valid;
    }
    if (spec.benchType === 'mech_restitution' && mechRestitution.mode === 'collision') {
      return !solveDirectCollision({
        m1Kg: mechRestitution.m1Kg,
        u1Mps: mechRestitution.u1Mps,
        m2Kg: mechRestitution.m2Kg,
        u2Mps: mechRestitution.u2Mps,
        restitutionE: mechRestitution.restitutionE,
      }).valid;
    }
    return false;
  }, [spec.benchType, mechJibCrane, mechBeam, mechRestitution]);

  const handleOpenImportModal = () => {
    setImportErrors([]);
    setCopiedShare(false);
    setImportModalOpen(true);
  };

  const handleSubmitImport = () => {
    const res = importCommunityExperiment(importDraftJson);
    if (!res.ok) {
      setImportErrors(res.errors);
      return;
    }
    setImportErrors([]);
    setImportModalOpen(false);
  };

  const handleExportJson = () => {
    const json = exportCurrentExperimentJson();
    const safeId = spec.id.replace(/[^A-Za-z0-9_-]/g, '_');
    downloadTextFile(`${safeId}.techne.json`, json, 'application/json;charset=utf-8');
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportDraftJson(text);
    setImportErrors([]);
  };

  const handleCopyShareUrl = () => {
    const shareUrl = buildShareUrl();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shareUrl);
    }
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  useEffect(() => {
    setExpandCh2(true);
  }, [spec.id]);

  const dmmText =
    spec.benchType === 'ac_rlc'
      ? `${((solvedAcRlc?.branchCurrents.AMM?.mag ?? 0) * 1000).toFixed(1)} mA`
      : spec.benchType === 'three_phase'
        ? `${(solvedThreePhase?.totalActivePowerW ?? 0).toFixed(0)} W`
        : spec.benchType === 'transformer'
          ? `${(solvedTransformer?.pInputW ?? 0).toFixed(1)} W`
          : spec.benchType === 'dc_machine'
            ? `${(solvedDcMachine?.speedRpm ?? 0).toFixed(0)} RPM`
            : spec.benchType === 'optics_microscope'
              ? `${microscope.carriageMm.toFixed(2)} mm`
              : spec.benchType === 'optics_laser'
                ? laser.mode === 'diffraction'
                  ? `${laser.wavelengthNm} nm`
                  : `L=${laser.fibreScreenMm} mm`
                : spec.benchType === 'optics_planck'
                  ? `Vs=${planck.retardingVoltsV.toFixed(2)} V`
                  : spec.benchType === 'sensor_pt100'
                    ? `T=${pt100.bathTempC.toFixed(1)} °C`
                    : spec.benchType === 'sensor_hall'
                      ? `I_coil=${hall.coilCurrentA.toFixed(1)} A`
                      : spec.benchType === 'sensor_ultrasonic'
                        ? `d=${ultrasonic.reflectorCm.toFixed(1)} cm`
                        : spec.benchType === 'em_sem' || spec.benchType === 'em_tem'
                          ? `${electronScope.beamKv}kV · ${electronScope.magnification}×`
                          : spec.benchType.startsWith('mech_')
                            ? spec.benchType === 'mech_friction'
                              ? `θ=${mechFriction.inclineDeg.toFixed(1)}°`
                              : spec.benchType === 'mech_restitution'
                                ? `e=${mechRestitution.restitutionE.toFixed(2)}`
                                : spec.benchType === 'mech_jib_crane'
                                  ? `W=${mechJibCrane.loadN}N`
                                  : spec.benchType === 'mech_bell_crank'
                                    ? `T=${mechBellCrank.springTensionN.toFixed(1)}N`
                                    : spec.benchType === 'mech_beam'
                                      ? `L=${mechBeam.lengthM}m`
                                      : spec.benchType === 'mech_robot_dh'
                                        ? `${mechRobot.rows.length}-DOF D-H`
                                        : `${spec.shortCode}`
                            : solved.dmmReading
              ? solved.dmmReading.fuseBlown
                ? 'FUSE BLOWN'
                : solved.dmmReading.mode === 'OFF'
                  ? 'OFF'
                  : formatCompact(solved.dmmReading.value, solved.dmmReading.unit)
              : '--';

  const ch1Text =
    spec.benchType === 'ac_rlc'
      ? `AC ${acRlc.frequencyHz}Hz · ${acRlc.rmsV}V`
      : spec.benchType === 'three_phase'
        ? `${threePhase.connection} ${threePhase.lineVoltageRmsV}V`
        : spec.benchType === 'transformer'
          ? `XF ${transformer.mode} · ${transformer.variacVoltageV}V`
          : spec.benchType === 'dc_machine'
            ? `${dcMachine.mode} · ${dcMachine.supplyVoltageV}V`
            : spec.benchType === 'optics_microscope'
              ? `Na 5893Å · ${microscope.medium}`
              : spec.benchType === 'optics_laser'
                ? `${laser.wavelengthNm}nm ${laser.mode}`
                : spec.benchType === 'optics_planck'
                  ? `Photocell ${planck.wavelengthNm}nm`
                  : spec.benchType === 'sensor_pt100'
                    ? `Pt100 Bath ${pt100.bathTempC.toFixed(1)}°C`
                    : spec.benchType === 'sensor_hall'
                      ? `Hall ${hall.sampleId} (${hall.coilCurrentA.toFixed(1)}A)`
                      : spec.benchType === 'sensor_ultrasonic'
                        ? `Ultrasonic ${ultrasonic.reflectorCm.toFixed(0)}cm`
                        : spec.benchType === 'em_sem'
                          ? `SEM ${electronScope.beamKv}kV · ${electronScope.detectorMode}`
                          : spec.benchType === 'em_tem'
                            ? `TEM ${electronScope.beamKv}kV · ${electronScope.temMode}`
                            : spec.benchType.startsWith('mech_')
                              ? `AMRD Mechanics (${spec.shortCode})`
                              : !psu.ch1.powerOn
          ? 'CH1 OFF'
          : solved.ch1State?.fuseBlown
            ? 'CH1 FUSE!'
            : `${(solved.ch1State?.terminalVoltageV ?? psu.ch1.coarseV + psu.ch1.fineV).toFixed(2)} V · ${(
                Math.abs(solved.ch1State?.outputCurrentA ?? 0) * 1000
              ).toFixed(2)} mA (${solved.ch1State?.mode ?? 'CV'})`;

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

  const hasErrors =
    solved.solution.diagnostics.some((d) => d.severity === 'error') ||
    psu.ch1.fuseBlown ||
    psu.ch2.fuseBlown ||
    dmm.fuseBlown;
  const hasWarnings = solved.solution.diagnostics.some((d) => d.severity === 'warning');

  return (
    <>
    <div
      className={`workbench-shell${presenterMode ? ' presenter-mode' : ''}`}
      data-testid="workbench-shell"
    >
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
            {experimentOrder.map((id) => (
              <option key={id} value={id}>
                {specs[id]?.title ?? id}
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
          <button
            type="button"
            className="btn toolbar-btn"
            data-testid="import-experiment-btn"
            onClick={handleOpenImportModal}
            title="Import a schemaVersion 1.0 community experiment JSON"
          >
            <FileUp size={13} />
            Import JSON
          </button>
          <button
            type="button"
            className="btn toolbar-btn"
            data-testid="export-json-btn"
            onClick={handleExportJson}
            title="Download active practical configuration as schemaVersion 1.0 JSON"
          >
            <Download size={13} />
            Export JSON
          </button>
          <button
            type="button"
            className={`btn toolbar-btn ${presenterMode ? 'btn-primary' : ''}`}
            data-testid="presenter-mode-btn"
            aria-pressed={presenterMode}
            onClick={togglePresenterMode}
            title="Toggle classroom projector Faculty Presenter Mode"
          >
            <Presentation size={13} />
            {presenterMode ? 'Exit Presenter' : 'Present'}
          </button>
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

        <aside className="twin-deck" aria-label="2D Schematic and Workbench Controls">
          <section className="deck-section">
            <div className="section-header">
              <span className="section-title">2D Circuit Twin</span>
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

            <div className="section-body" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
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
                  {spec.benchType === 'ac_rlc'
                    ? `AC Phasor Loop · ${wires.length} wires`
                    : spec.benchType === 'three_phase'
                      ? `3-Phase ${threePhase.connection} Network · ${wires.length} wires`
                      : spec.benchType === 'transformer'
                        ? `1-Ph Transformer ${transformer.mode} · ${wires.length} wires`
                        : spec.benchType === 'dc_machine'
                          ? `DC Shunt ${dcMachine.mode} · Cut-Out Active`
                          : spec.benchType === 'optics_microscope'
                            ? `${microscope.mode === 'newton' ? "Newton's Rings" : 'Wedge Film'} · μ=${microscope.medium}`
                            : spec.benchType === 'optics_laser'
                              ? `Laser ${laser.mode} · ${laser.wavelengthNm}nm`
                              : spec.benchType === 'optics_planck'
                                ? `Photocell · ${planck.wavelengthNm}nm`
                                : spec.benchType === 'sensor_pt100'
                                  ? `Pt100 RTD · ${pt100.twoWireFault ? '2-Wire Lead' : '3-Wire Comp'}`
                                  : spec.benchType === 'sensor_hall'
                                    ? `Hall Probe · ${hall.sampleId}`
                                    : spec.benchType === 'sensor_ultrasonic'
                                      ? `Ultrasonic · ${ultrasonic.carrierKhz}kHz`
                                      : spec.benchType === 'em_sem'
                                        ? `SEM Column · WD=${electronScope.workingDistanceMm}mm`
                                        : spec.benchType === 'em_tem'
                                          ? `TEM Column · L=${electronScope.cameraLengthMm}mm`
                                          : spec.benchType.startsWith('mech_')
                                            ? `Mechanics Engine · @techne/engine`
                                            : `${solved.netlist.stats.activeNetCount} nets · ${components.length} parts · ${wires.length} wires`}
                </span>
              </div>

              {parallelAmmeterViolation && (
                <div
                  className="mono"
                  data-testid="parallel-ammeter-warning"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '5px 8px',
                    borderRadius: 4,
                    border: '1px solid rgba(255,56,92,0.55)',
                    background: 'rgba(255,56,92,0.12)',
                    color: '#fca5a5',
                    fontSize: 10.5,
                  }}
                >
                  <AlertTriangle size={14} />
                  <span>
                    Parallel Ammeter Rejected: Never place DMM in {dmm.mode} across a supply rail — wire strictly IN SERIES!
                  </span>
                </div>
              )}

              {mode === 'guided' && guidedProgress.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    padding: '5px 8px',
                    borderRadius: 4,
                    border: '1px solid var(--rule-soft)',
                    background: 'var(--bg-inset)',
                  }}
                >
                  {guidedProgress.map((st, idx) => (
                    <div
                      key={st.id}
                      data-testid={`guided-step-${st.id}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 11,
                        color: st.completed ? 'var(--led-green)' : 'var(--ink-dim)',
                      }}
                    >
                      <ShieldCheck size={12} />
                      <span>
                        Step {idx + 1}: {st.title}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="deck-section">
            <div className="section-header" style={{ gap: 8 }}>
              <div className="seg-group" role="tablist" aria-label="Workbench Panel">
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckTab === 'controls'}
                  className={`seg-btn ${deckTab === 'controls' ? 'active' : ''}`}
                  data-testid="tab-instruments"
                  onClick={() => setDeckTab('controls')}
                >
                  Controls
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckTab === 'wires'}
                  className={`seg-btn ${deckTab === 'wires' ? 'active' : ''}`}
                  data-testid="tab-wires"
                  onClick={() => setDeckTab('wires')}
                >
                  Wires ({wires.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckTab === 'observations'}
                  className={`seg-btn ${deckTab === 'observations' ? 'active' : ''}`}
                  data-testid="tab-observations"
                  onClick={() => setDeckTab('observations')}
                >
                  Data & Plot ({observations.length})
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={recordObservation}
                disabled={recordDisabled}
                style={{ opacity: recordDisabled ? 0.45 : 1 }}
                data-testid="record-reading-btn"
              >
                Record Reading ({observations.length})
              </button>
            </div>

            <div className="section-body" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {deckTab === 'controls' && (
                <>
                  {spec.benchType === 'optics' && (
                    <div
                      style={{
                        border: '1px solid rgba(63,228,255,0.28)',
                        borderRadius: 5,
                        background: '#0d131a',
                        padding: 9,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                      }}
                      data-testid="panel-optical-rail"
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--trace)' }}>
                          OPTICAL RAIL · FILTER LENSES & CARRIAGE
                        </span>
                        <button
                          type="button"
                          className="btn mono"
                          data-testid="lamp-toggle-btn"
                          style={{
                            padding: '2px 8px',
                            fontSize: 10,
                            color: optics.lampOn ? '#fde047' : 'var(--ink-mute)',
                          }}
                          onClick={() => updateOptics({ lampOn: !optics.lampOn })}
                        >
                          Lamp {optics.lampOn ? 'ON' : 'OFF'}
                        </button>
                      </div>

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
                                background: active ? 'rgba(255,255,255,0.09)' : 'var(--bg-elevated)',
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
                          gap: 12,
                          fontSize: 10.5,
                          color: 'var(--ink-dim)',
                        }}
                      >
                        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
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

                        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span>Distance {optics.distanceCm} cm</span>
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

                  {spec.variableLoadId && (
                    <div
                      style={{
                        border: '1px solid var(--rule-soft)',
                        borderRadius: 4,
                        background: 'var(--bg-inset)',
                        padding: '6px 10px',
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
                          {loadComp && loadComp.kind === 'resistor' ? `${loadComp.resistanceOhms} Ω` : 'PULLED'}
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
                        style={{ fontSize: 10.5, padding: '2px 8px' }}
                        data-testid="toggle-load-btn"
                        onClick={() => toggleComponentPresent(spec.variableLoadId!)}
                      >
                        {loadComp ? `Pull ${spec.variableLoadId} (Voc/Isc)` : `Re-seat ${spec.variableLoadId}`}
                      </button>
                    </div>
                  )}

                  {spec.benchType === 'ac_rlc' && <AcRlcBenchPanel />}

                  {spec.benchType === 'three_phase' && <ThreePhaseBenchPanel />}

                  {spec.benchType === 'transformer' && <TransformerBenchPanel />}

                  {spec.benchType === 'dc_machine' && <DcMachineBenchPanel />}

                  {spec.benchType === 'optics_microscope' && <OpticsMicroscopePanel key={`${experimentId}-${resetCount}`} />}

                  {spec.benchType === 'optics_laser' && <LaserFibrePanel key={`${experimentId}-${resetCount}`} />}

                  {spec.benchType === 'optics_planck' && <PlanckPhotocellPanel key={`${experimentId}-${resetCount}`} />}

                  {spec.benchType === 'sensor_pt100' && <Pt100Panel key={`${experimentId}-${resetCount}`} />}

                  {spec.benchType === 'sensor_hall' && <HallEffectPanel key={`${experimentId}-${resetCount}`} />}

                  {spec.benchType === 'sensor_ultrasonic' && <UltrasonicPanel key={`${experimentId}-${resetCount}`} />}

                  {(spec.benchType === 'em_sem' || spec.benchType === 'em_tem') && (
                    <ElectronScopePanel key={`${experimentId}-${resetCount}`} />
                  )}

                  {spec.benchType.startsWith('mech_') &&
                    spec.benchType !== 'mech_robot_dh' &&
                    spec.benchType !== 'mech_code_vector' &&
                    spec.benchType !== 'mech_code_beam' && (
                      <MechanicsLabPanel key={`${experimentId}-${resetCount}`} />
                    )}

                  {spec.benchType === 'mech_robot_dh' && (
                    <RobotKinematicsPanel key={`${experimentId}-${resetCount}`} />
                  )}

                  {(spec.benchType === 'mech_code_vector' || spec.benchType === 'mech_code_beam') && (
                    <CodeMechanicsPanel key={`${experimentId}-${resetCount}`} />
                  )}

                  {spec.hasCrossCheck && <CrossCheckPanel />}

                  {spec.hasFgenCro && <SignalScopeRack />}

                  {Boolean(spec.colorCodeTargetId) && <ResistorCodeLab key={experimentId} />}

                  {(spec.benchType === 'optics' || spec.benchType === 'breadboard') && (
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <PhysitechPHY8240D showCh2={expandCh2} />
                        {!expandCh2 && (
                          <button
                            type="button"
                            className="btn mono"
                            style={{ alignSelf: 'flex-end', fontSize: 10, padding: '2px 7px', color: 'var(--ink-mute)' }}
                            onClick={() => setExpandCh2(true)}
                          >
                            + Expand CH2
                          </button>
                        )}
                      </div>

                      <DigitalMultimeter />
                    </>
                  )}
                </>
              )}

              {deckTab === 'wires' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-mute)' }}>
                    Active Patch Wires ({wires.length}) — click any cable below or in 3D to unplug:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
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

              {deckTab === 'observations' && <ObservationDeck />}

              {(spec.benchType === 'optics' || spec.benchType === 'breadboard') && solved.solution.diagnostics.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {solved.solution.diagnostics.map((d, idx) => (
                    <div
                      key={`${d.code}-${idx}`}
                      className="mono"
                      data-testid={`diag-${d.code}`}
                      style={{
                        fontSize: 10.5,
                        padding: '4px 8px',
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
            </div>
          </section>
        </aside>
      </main>

      <footer className="statusbar">
        <div className="status-left">
          <span className="status-badge">
            <span className={`dot ${hasErrors ? 'err' : hasWarnings ? 'warn' : ''}`} />
            {spec.benchType === 'ac_rlc'
              ? solvedAcRlc?.converged
                ? 'AC PHASOR CONVERGED'
                : 'AC SOLVE FAILED'
              : spec.benchType === 'three_phase'
                ? solvedThreePhase?.converged
                  ? '3-PHASE CONVERGED'
                  : '3-PHASE SOLVE FAILED'
                : spec.benchType === 'transformer'
                  ? solvedTransformer?.converged
                    ? 'TRANSFORMER CONVERGED'
                    : 'XFMR SOLVE FAILED'
                  : spec.benchType === 'dc_machine'
                    ? solvedDcMachine?.fieldRunawayWarning
                      ? 'OVERSPEED RUNAWAY!'
                      : 'DC MACHINE SOLVED'
                    : spec.benchType.startsWith('optics_')
                      ? 'OPTICS SOLVED'
                      : spec.benchType.startsWith('sensor_')
                        ? 'SENSORS SOLVED'
                        : spec.benchType.startsWith('em_')
                          ? 'ELECTRON OPTICS SOLVED'
                          : spec.benchType.startsWith('mech_')
                            ? 'MECHANICS SOLVED'
                            : solved.solution.converged
                      ? 'MNA CONVERGED'
                      : 'SOLVER FAILED'}
          </span>
          {spec.benchType === 'ac_rlc' ? (
            <>
              <span>Freq: {acRlc.frequencyHz} Hz</span>
              <span>Balance err: {(solvedAcRlc?.powerBalanceErrorVa ?? 0).toExponential(1)} VA</span>
            </>
          ) : spec.benchType === 'three_phase' ? (
            <>
              <span>{threePhase.connection}</span>
              <span>P={solvedThreePhase?.totalActivePowerW.toFixed(1) ?? '0.0'} W</span>
            </>
          ) : spec.benchType === 'transformer' ? (
            <>
              <span>Mode: {transformer.mode}</span>
              <span>V2={(solvedTransformer?.v2V ?? 0).toFixed(1)} V</span>
            </>
          ) : spec.benchType === 'dc_machine' ? (
            <>
              <span>{dcMachine.mode}</span>
              <span>N={(solvedDcMachine?.speedRpm ?? 0).toFixed(0)} RPM</span>
            </>
          ) : spec.benchType === 'optics_microscope' ? (
            <>
              <span>Pos: {microscope.carriageMm.toFixed(2)} mm</span>
              <span>Medium: {microscope.medium}</span>
            </>
          ) : spec.benchType === 'optics_laser' ? (
            <>
              <span>λ={laser.wavelengthNm} nm</span>
              <span>{laser.mode === 'diffraction' ? `${laser.linesPerMm} l/mm` : `L=${laser.fibreScreenMm} mm`}</span>
            </>
          ) : spec.benchType === 'optics_planck' ? (
            <>
              <span>Filter: {planck.wavelengthNm} nm</span>
              <span>V_stop={planck.retardingVoltsV.toFixed(2)} V</span>
            </>
          ) : spec.benchType === 'sensor_pt100' ? (
            <>
              <span>Bath: {pt100.bathTempC.toFixed(1)} °C</span>
              <span>R_bal={pt100.bridgeBalanceOhms.toFixed(2)} Ω</span>
            </>
          ) : spec.benchType === 'sensor_hall' ? (
            <>
              <span>Sample: {hall.sampleId}</span>
              <span>I_coil={hall.coilCurrentA.toFixed(1)} A</span>
            </>
          ) : spec.benchType === 'sensor_ultrasonic' ? (
            <>
              <span>Dist: {ultrasonic.reflectorCm.toFixed(1)} cm</span>
              <span>T={ultrasonic.ambientTempC} °C</span>
            </>
          ) : spec.benchType === 'em_sem' || spec.benchType === 'em_tem' ? (
            <>
              <span>HV={electronScope.beamKv} kV</span>
              <span>{electronScope.scope === 'TEM' ? electronScope.temMode : electronScope.detectorMode}</span>
            </>
          ) : spec.benchType.startsWith('mech_') ? (
            <>
              <span>Rig: {spec.benchType}</span>
              <span>{spec.shortCode}</span>
            </>
          ) : (
            <>
              <span>NR iters: {solved.solution.nrIterations}</span>
              <span>Solve: {solved.solveMs.toFixed(1)} ms</span>
              <span>KCL residual: {solved.solution.kclMaxResidualA.toExponential(1)} A</span>
            </>
          )}
        </div>
        <div className="status-right">
          <span>
            Topology: {topologyMatchesTarget ? 'VERIFIED' : 'WIRING IN PROGRESS'}
          </span>
          <span>@techne/engine</span>
        </div>
      </footer>
    </div>

    {importModalOpen && (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Import Community Experiment" data-testid="import-json-modal">
        <div className="modal-card">
          <div className="section-header" style={{ borderRadius: '6px 6px 0 0' }}>
            <span className="section-title">Community Experiment Schema (v1.0) · Import & Share</span>
            <button
              type="button"
              className="btn mono"
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setImportModalOpen(false)}
              aria-label="Close modal"
            >
              <X size={13} />
            </button>
          </div>
          <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
              <label className="btn mono" style={{ fontSize: 11, cursor: 'pointer' }}>
                <FileUp size={12} /> Choose .json File
                <input
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                />
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn mono"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    setImportDraftJson(SAMPLE_COMMUNITY_EXPERIMENT_JSON);
                    setImportErrors([]);
                  }}
                >
                  Load Voltage Divider Template
                </button>
                <button
                  type="button"
                  className="btn mono"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    const parsed = JSON.parse(exportCurrentExperimentJson()) as Record<string, unknown>;
                    if (typeof parsed.id === 'string' && !parsed.id.endsWith('-CUSTOM')) {
                      parsed.id = `${parsed.id}-CUSTOM`.slice(0, 48);
                      parsed.shortCode = `${String(parsed.shortCode ?? parsed.id)}-C`.slice(0, 24);
                    }
                    setImportDraftJson(JSON.stringify(parsed, null, 2));
                    setImportErrors([]);
                  }}
                >
                  Copy Active Lab JSON
                </button>
                <button
                  type="button"
                  className="btn mono"
                  style={{ fontSize: 11 }}
                  onClick={handleCopyShareUrl}
                >
                  {copiedShare ? <Check size={11} /> : <Copy size={11} />}
                  {copiedShare ? 'Share URL Copied' : 'Copy Share URL'}
                </button>
              </div>
            </div>

            <textarea
              data-testid="import-json-textarea"
              className="mono"
              value={importDraftJson}
              onChange={(e) => setImportDraftJson(e.target.value)}
              spellCheck={false}
              rows={13}
              style={{
                width: '100%',
                background: 'var(--bg-inset)',
                color: 'var(--ink)',
                border: '1px solid var(--rule)',
                borderRadius: 4,
                padding: 10,
                fontSize: 11,
                resize: 'vertical',
              }}
            />

            {importErrors.length > 0 && (
              <div
                data-testid="import-json-error"
                className="mono"
                style={{
                  padding: '8px 10px',
                  borderRadius: 4,
                  border: '1px solid rgba(255,56,92,0.55)',
                  background: 'rgba(255,56,92,0.12)',
                  color: '#fca5a5',
                  fontSize: 11,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  maxHeight: 120,
                  overflowY: 'auto',
                }}
              >
                {importErrors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setImportModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="import-json-submit"
                onClick={handleSubmitImport}
              >
                Validate & Load Practical
              </button>
            </div>
          </div>
        </div>
      </div>
    )}

    {shareHashError && (
      <div
        role="alert"
        className="mono"
        data-testid="share-hash-error"
        style={{
          position: 'fixed',
          bottom: 40,
          left: 16,
          zIndex: 70,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '8px 12px',
          borderRadius: 5,
          border: '1px solid rgba(255,56,92,0.6)',
          background: '#190c11',
          color: '#fca5a5',
          fontSize: 11.5,
        }}
      >
        <AlertTriangle size={14} />
        <span>{shareHashError}</span>
        <button
          type="button"
          className="btn mono"
          style={{ padding: '2px 6px', fontSize: 10.5 }}
          onClick={clearShareHashError}
        >
          Dismiss
        </button>
      </div>
    )}

    <section className="print-sheet" data-testid="print-sheet" aria-hidden="true">
      <div className="print-sheet-header">
        <div>
          <h1>TECHNE Virtual Engineering Laboratory — Practical Observation Sheet</h1>
          <p>{spec.subject} · {spec.shortCode} · {spec.title}</p>
        </div>
        <div className="print-meta">
          <div>Date: __________________</div>
          <div>Roll No.: ________________</div>
        </div>
      </div>
      <div className="print-formula">
        <strong>Governing Relation:</strong> {spec.formulaNote}
      </div>
      <table className="print-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Input / V_CH1</th>
            <th>V_CH2</th>
            <th>Reading</th>
            <th>Load / Condition</th>
            <th>Timestamp</th>
          </tr>
        </thead>
        <tbody>
          {observations.length === 0 ? (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 14 }}>
                No recorded observations captured yet.
              </td>
            </tr>
          ) : (
            observations.map((row, idx) => (
              <tr key={row.id}>
                <td>{idx + 1}</td>
                <td>{row.frequencyHz != null ? `${row.frequencyHz} Hz` : row.psuCh1V.toFixed(2)}</td>
                <td>{row.psuCh2V.toFixed(2)}</td>
                <td>{row.dmmValue.toFixed(3)} {row.dmmUnit}</td>
                <td>{row.loadOhms != null ? `${row.loadOhms} Ω (${row.loadPowerMw?.toFixed(2) ?? '--'} mW)` : row.wavelengthLabel}</td>
                <td>{row.timestamp}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <div className="print-signoff">
        <span>Student Signature: ________________________</span>
        <span>Faculty Verification: ________________________</span>
      </div>
    </section>
    </>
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
