import { evaluateBeamAlgorithmParity, evaluateVectorAlgorithmParity } from '@techne/engine';
import { useLab } from '../store/labStore.js';

/**
 * Interactive Code-Driven Mechanics Workbench Panels:
 * - AMRD-11: Algorithmic Coplanar Force Resultant Sandbox
 * - AMRD-12: Algorithmic Beam Support Reactions Sandbox
 */
export function CodeMechanicsPanel() {
  const {
    spec,
    mechCodeVector,
    mechCodeBeam,
    observations,
    updateMechCodeVector,
    updateMechCodeBeam,
    recordObservation,
  } = useLab();

  if (spec.benchType === 'mech_code_vector') {
    const pv = evaluateVectorAlgorithmParity(mechCodeVector.forces, mechCodeVector);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }} data-testid="panel-mech-code-vector">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
            AMRD-11 · VECTOR ALGORITHM SANDBOX
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="btn mono"
              style={{ fontSize: 9.5, padding: '2px 6px' }}
              data-testid="code-vec-valid-preset"
              onClick={() =>
                updateMechCodeVector({
                  fxExpr: 'F * cos(rad(deg))',
                  fyExpr: 'F * sin(rad(deg))',
                  resultantExpr: 'hypot(sumFx, sumFy)',
                  angleExpr: 'deg(atan2(sumFy, sumFx))',
                })
              }
            >
              Valid C/Math
            </button>
            <button
              type="button"
              className="btn mono"
              style={{ fontSize: 9.5, padding: '2px 6px', color: '#fca5a5' }}
              data-testid="code-vec-bug-preset"
              onClick={() => updateMechCodeVector({ fxExpr: 'F * cos(deg)', fyExpr: 'F * sin(deg)' })}
            >
              Test Deg-Bug
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }} className="mono">
          <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Fxᵢ Expression (F, deg)
            <input
              type="text"
              value={mechCodeVector.fxExpr}
              data-testid="code-vec-fx-input"
              onChange={(e) => updateMechCodeVector({ fxExpr: e.target.value })}
              style={{ width: '100%', background: '#090d14', color: '#38bdf8', border: '1px solid #334155', borderRadius: 3, padding: '3px 6px', fontSize: 10.5 }}
            />
          </label>
          <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Fyᵢ Expression (F, deg)
            <input
              type="text"
              value={mechCodeVector.fyExpr}
              data-testid="code-vec-fy-input"
              onChange={(e) => updateMechCodeVector({ fyExpr: e.target.value })}
              style={{ width: '100%', background: '#090d14', color: '#38bdf8', border: '1px solid #334155', borderRadius: 3, padding: '3px 6px', fontSize: 10.5 }}
            />
          </label>
          <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Resultant R (sumFx, sumFy)
            <input
              type="text"
              value={mechCodeVector.resultantExpr}
              data-testid="code-vec-r-input"
              onChange={(e) => updateMechCodeVector({ resultantExpr: e.target.value })}
              style={{ width: '100%', background: '#090d14', color: '#22e56b', border: '1px solid #334155', borderRadius: 3, padding: '3px 6px', fontSize: 10.5 }}
            />
          </label>
          <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Angle θ° (sumFx, sumFy)
            <input
              type="text"
              value={mechCodeVector.angleExpr}
              data-testid="code-vec-angle-input"
              onChange={(e) => updateMechCodeVector({ angleExpr: e.target.value })}
              style={{ width: '100%', background: '#090d14', color: '#22e56b', border: '1px solid #334155', borderRadius: 3, padding: '3px 6px', fontSize: 10.5 }}
            />
          </label>
        </div>

        <div
          className="mono"
          data-testid="code-vec-status"
          style={{
            fontSize: 10.5,
            padding: '5px 8px',
            borderRadius: 4,
            background: '#090d14',
            border: '1px solid var(--rule-soft)',
            color: pv.matched ? '#22e56b' : '#ef4444',
          }}
        >
          {pv.matched
            ? `PARITY VERIFIED · Code R=${pv.userResultantN.toFixed(3)}N @ ${pv.userAngleDeg.toFixed(1)}° == Engine ${pv.engineResultantN.toFixed(3)}N`
            : pv.codeOk
              ? `ALGORITHM BUG · Code (${pv.userFxN.toFixed(1)}, ${pv.userFyN.toFixed(1)}) R=${pv.userResultantN.toFixed(2)}N@${pv.userAngleDeg.toFixed(1)}° vs Engine ${pv.engineResultantN.toFixed(2)}N@${pv.engineAngleDeg.toFixed(1)}°`
              : `EVAL ERROR: ${pv.error ?? 'Invalid expression'}`}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '44px 1fr 1fr', gap: 6, color: 'var(--ink-mute)', fontSize: 9.5 }} className="mono">
            <span>Vec</span>
            <span>Magnitude (N)</span>
            <span>Angle (°)</span>
          </div>
          {mechCodeVector.forces.map((f, idx) => (
            <div key={f.id} style={{ display: 'grid', gridTemplateColumns: '44px 1fr 1fr', gap: 6, alignItems: 'center' }} className="mono">
              <span style={{ fontSize: 10, color: '#cbd5e1' }}>{f.label}</span>
              <label style={{ fontSize: 9, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="range"
                  min={2}
                  max={35}
                  step={1}
                  value={f.magnitudeN}
                  data-testid={`code-vec-mag-${idx}`}
                  onChange={(e) =>
                    updateMechCodeVector({
                      forces: mechCodeVector.forces.map((item, i) =>
                        i === idx ? { ...item, magnitudeN: Number(e.target.value) } : item,
                      ),
                    })
                  }
                  style={{ width: '100%' }}
                />
                <span style={{ minWidth: 26 }}>{f.magnitudeN}N</span>
              </label>
              <label style={{ fontSize: 9, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  value={f.angleDeg}
                  onChange={(e) =>
                    updateMechCodeVector({
                      forces: mechCodeVector.forces.map((item, i) =>
                        i === idx ? { ...item, angleDeg: Number(e.target.value) } : item,
                      ),
                    })
                  }
                  style={{ width: '100%' }}
                />
                <span style={{ minWidth: 28 }}>{f.angleDeg}°</span>
              </label>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary mono" data-testid="mech-capture-btn" onClick={recordObservation}>
            Capture Trial ({observations.length})
          </button>
        </div>
      </div>
    );
  }

  // AMRD-12 Algorithmic Support Reactions Sandbox
  const pb = evaluateBeamAlgorithmParity(mechCodeBeam);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }} data-testid="panel-mech-code-beam">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
          AMRD-12 · REACTION ALGORITHM SANDBOX
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className="btn mono"
            style={{ fontSize: 9.5, padding: '2px 6px' }}
            data-testid="code-beam-valid-preset"
            onClick={() =>
              updateMechCodeBeam({
                rbExpr: '(w1 * (x1 - xA) + w2 * (x2 - xA) + udl * L * (L / 2 - xA)) / (xB - xA)',
                raExpr: 'w1 + w2 + udl * L - Rb',
              })
            }
          >
            Valid Moments
          </button>
          <button
            type="button"
            className="btn mono"
            style={{ fontSize: 9.5, padding: '2px 6px', color: '#fca5a5' }}
            data-testid="code-beam-bug-preset"
            onClick={() => updateMechCodeBeam({ rbExpr: '(w1 * x1 + w2 * x2) / L' })}
          >
            Test Moment-Bug
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }} className="mono">
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          Rb Formula (w1, x1, w2, x2, udl, L, xA, xB)
          <input
            type="text"
            value={mechCodeBeam.rbExpr}
            data-testid="code-beam-rb-input"
            onChange={(e) => updateMechCodeBeam({ rbExpr: e.target.value })}
            style={{ width: '100%', background: '#090d14', color: '#38bdf8', border: '1px solid #334155', borderRadius: 3, padding: '3px 6px', fontSize: 10.5 }}
          />
        </label>
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          Ra Formula (w1, w2, udl, L, Rb)
          <input
            type="text"
            value={mechCodeBeam.raExpr}
            data-testid="code-beam-ra-input"
            onChange={(e) => updateMechCodeBeam({ raExpr: e.target.value })}
            style={{ width: '100%', background: '#090d14', color: '#22e56b', border: '1px solid #334155', borderRadius: 3, padding: '3px 6px', fontSize: 10.5 }}
          />
        </label>
      </div>

      <div
        className="mono"
        data-testid="code-beam-status"
        style={{
          fontSize: 10.5,
          padding: '5px 8px',
          borderRadius: 4,
          background: '#090d14',
          border: '1px solid var(--rule-soft)',
          color: pb.matched ? '#22e56b' : '#ef4444',
        }}
      >
        {pb.matched
          ? `PARITY VERIFIED · RA=${pb.engineRaN.toFixed(2)}N · RB=${pb.engineRbN.toFixed(2)}N`
          : pb.codeOk
            ? `FORMULA BUG · Code(${pb.userRaN.toFixed(1)}, ${pb.userRbN.toFixed(1)}) != Engine(${pb.engineRaN.toFixed(1)}, ${pb.engineRbN.toFixed(1)})`
            : `EVAL ERROR: ${pb.error ?? 'Invalid expression'}`}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }} className="mono">
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          w₁ = {mechCodeBeam.w1N} N
          <input
            type="range"
            min={10}
            max={120}
            step={5}
            value={mechCodeBeam.w1N}
            onChange={(e) => updateMechCodeBeam({ w1N: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          x₁ = {mechCodeBeam.x1M.toFixed(1)} m
          <input
            type="range"
            min={0.5}
            max={5.5}
            step={0.5}
            value={mechCodeBeam.x1M}
            data-testid="code-beam-x1-slider"
            onChange={(e) => updateMechCodeBeam({ x1M: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          w₂ = {mechCodeBeam.w2N} N
          <input
            type="range"
            min={0}
            max={120}
            step={5}
            value={mechCodeBeam.w2N}
            onChange={(e) => updateMechCodeBeam({ w2N: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          x₂ = {mechCodeBeam.x2M.toFixed(1)} m
          <input
            type="range"
            min={0.5}
            max={5.5}
            step={0.5}
            value={mechCodeBeam.x2M}
            onChange={(e) => updateMechCodeBeam({ x2M: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          Support x_A = {mechCodeBeam.supportAXM.toFixed(1)} m
          <input
            type="range"
            min={0}
            max={Math.min(2.5, mechCodeBeam.supportBXM - 0.5)}
            step={0.5}
            value={mechCodeBeam.supportAXM}
            onChange={(e) => updateMechCodeBeam({ supportAXM: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
          Support x_B = {mechCodeBeam.supportBXM.toFixed(1)} m
          <input
            type="range"
            min={Math.max(3.0, mechCodeBeam.supportAXM + 0.5)}
            max={mechCodeBeam.lengthM}
            step={0.5}
            value={mechCodeBeam.supportBXM}
            onChange={(e) => updateMechCodeBeam({ supportBXM: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ fontSize: 9.5, color: 'var(--ink-mute)', gridColumn: '1 / span 2' }}>
          UDL w = {mechCodeBeam.udlNpm} N/m
          <input
            type="range"
            min={0}
            max={40}
            step={5}
            value={mechCodeBeam.udlNpm}
            onChange={(e) => updateMechCodeBeam({ udlNpm: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary mono" data-testid="mech-capture-btn" onClick={recordObservation}>
          Capture Trial ({observations.length})
        </button>
      </div>
    </div>
  );
}
