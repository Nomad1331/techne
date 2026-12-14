import { AlertOctagon, Cog } from 'lucide-react';
import { useLab } from '../store/labStore.js';

export function DcMachineBenchPanel() {
  const { dcMachine, updateDcMachine, solvedDcMachine } = useLab();
  const res = solvedDcMachine;

  return (
    <div
      style={{
        border: '1px solid rgba(34, 229, 107, 0.35)',
        borderRadius: 5,
        background: '#091017',
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
      data-testid="panel-dc-machine"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: '#22e56b' }}>
          <Cog size={14} />
          <span>DC SHUNT MACHINE · 3D CUT-OUT</span>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn mono ${dcMachine.mode === 'MOTOR' ? 'active' : ''}`}
              data-testid="dcm-mode-motor"
              onClick={() => updateDcMachine({ mode: 'MOTOR' })}
            >
              Motor
            </button>
            <button
              type="button"
              className={`seg-btn mono ${dcMachine.mode === 'GENERATOR' ? 'active' : ''}`}
              data-testid="dcm-mode-gen"
              onClick={() => updateDcMachine({ mode: 'GENERATOR', fieldOpenFault: false })}
            >
              Generator
            </button>
          </div>

          <button
            type="button"
            className="btn mono"
            style={{ padding: '2px 7px', fontSize: 10, color: dcMachine.explodedCutout ? '#38bdf8' : 'var(--ink-dim)' }}
            data-testid="dcm-explode-btn"
            onClick={() => updateDcMachine({ explodedCutout: !dcMachine.explodedCutout })}
          >
            {dcMachine.explodedCutout ? 'Assemble Frame' : 'Explode Cut-Out'}
          </button>
        </div>
      </div>

      {res?.fieldRunawayWarning && (
        <div
          className="mono"
          data-testid="dcm-runaway-warning"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            padding: '6px 8px',
            borderRadius: 4,
            border: '1px solid rgba(255,56,92,0.75)',
            background: 'rgba(255,56,92,0.18)',
            color: '#fda4af',
            fontSize: 10.5,
            fontWeight: 600,
          }}
        >
          <AlertOctagon size={14} />
          <span>ZERO-FIELD OVERSPEED RUNAWAY ({res.speedRpm.toFixed(0)} RPM)! Re-close Shunt Field!</span>
        </div>
      )}

      {/* Telemetry Tiles */}
      <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, fontSize: 10.5 }}>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>Speed N</div>
          <div style={{ color: res?.fieldRunawayWarning ? '#ff385c' : '#22e56b', fontWeight: 700 }} data-testid="dcm-rpm">
            {(res?.speedRpm ?? 0).toFixed(0)} RPM
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>Field I_f</div>
          <div style={{ color: '#fbbf24', fontWeight: 700 }} data-testid="dcm-if-a">
            {(res?.fieldCurrentA ?? 0).toFixed(2)} A
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>Armature I_a</div>
          <div style={{ color: '#38bdf8', fontWeight: 700 }} data-testid="dcm-ia-a">
            {(res?.armatureCurrentA ?? 0).toFixed(2)} A
          </div>
        </div>
        <div style={{ background: '#0d151d', padding: '5px 7px', borderRadius: 4 }}>
          <div style={{ color: 'var(--ink-mute)', fontSize: 9.5 }}>{dcMachine.mode === 'MOTOR' ? 'Back EMF' : 'V_term'}</div>
          <div style={{ color: 'var(--ink)', fontWeight: 700 }} data-testid="dcm-emf-v">
            {(dcMachine.mode === 'MOTOR' ? res?.backEmfOrEgV ?? 0 : res?.terminalVoltageV ?? 0).toFixed(1)} V
          </div>
        </div>
      </div>

      {/* Sliders & Field Open Fault */}
      <div className="mono" style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 10.5, color: 'var(--ink-dim)' }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {dcMachine.mode === 'MOTOR' ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, flex: 1 }}>
              <span>V_a {dcMachine.supplyVoltageV}V</span>
              <input
                type="range"
                min={0}
                max={240}
                step={10}
                data-testid="dcm-va-slider"
                value={dcMachine.supplyVoltageV}
                onChange={(e) => updateDcMachine({ supplyVoltageV: Number(e.target.value) })}
              />
            </label>
          ) : (
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, flex: 1 }}>
              <span>Gen R_L {dcMachine.generatorLoadOhms}Ω</span>
              <input
                type="range"
                min={10}
                max={150}
                step={5}
                data-testid="dcm-gen-rl-slider"
                value={dcMachine.generatorLoadOhms}
                onChange={(e) => updateDcMachine({ generatorLoadOhms: Number(e.target.value) })}
              />
            </label>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, flex: 1 }}>
            <span>Field R_f +{dcMachine.fieldRheostatOhms}Ω</span>
            <input
              type="range"
              min={0}
              max={300}
              step={20}
              data-testid="dcm-rf-slider"
              value={dcMachine.fieldRheostatOhms}
              onChange={(e) => updateDcMachine({ fieldRheostatOhms: Number(e.target.value) })}
            />
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {dcMachine.mode === 'MOTOR' ? (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span>Arm R_a +{dcMachine.armatureRheostatOhms}Ω</span>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={1}
                  data-testid="dcm-ra-slider"
                  value={dcMachine.armatureRheostatOhms}
                  onChange={(e) => updateDcMachine({ armatureRheostatOhms: Number(e.target.value) })}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span>Prony Brake {dcMachine.loadTorqueNm.toFixed(1)} N·m</span>
                <input
                  type="range"
                  min={0.2}
                  max={5.0}
                  step={0.2}
                  data-testid="dcm-torque-slider"
                  value={dcMachine.loadTorqueNm}
                  onChange={(e) => updateDcMachine({ loadTorqueNm: Number(e.target.value) })}
                />
              </label>
            </div>
          ) : (
            <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span>Prime Mover {dcMachine.primeMoverRpm} RPM</span>
              <input
                type="range"
                min={400}
                max={2000}
                step={50}
                data-testid="dcm-pm-slider"
                value={dcMachine.primeMoverRpm}
                onChange={(e) => updateDcMachine({ primeMoverRpm: Number(e.target.value) })}
              />
            </label>
          )}

          <button
            type="button"
            className="btn mono"
            data-testid="dcm-field-open-btn"
            style={{
              padding: '3px 8px',
              fontSize: 10.5,
              borderColor: dcMachine.fieldOpenFault ? '#ff385c' : 'var(--rule)',
              color: dcMachine.fieldOpenFault ? '#ff7a93' : '#fbbf24',
            }}
            onClick={() => updateDcMachine({ fieldOpenFault: !dcMachine.fieldOpenFault })}
          >
            {dcMachine.fieldOpenFault ? 'Field Circuit: OPEN (Fault)' : 'Break Field Circuit'}
          </button>
        </div>
      </div>
    </div>
  );
}
