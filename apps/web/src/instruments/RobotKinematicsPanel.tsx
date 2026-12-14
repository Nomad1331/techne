import { useState } from 'react';
import {
  ROBOT_DH_PRESETS,
  solveForwardKinematics,
  solveInverseKinematics,
  type DHRowInput,
  type RobotPresetId,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

const PRESET_LIST: Array<{ id: RobotPresetId; label: string }> = [
  { id: 'planar_2r', label: '2R Planar' },
  { id: 'planar_3r', label: '3R Planar' },
  { id: 'articulated_3r', label: '3R Spatial' },
  { id: 'scara_rrpr', label: 'SCARA' },
  { id: 'stanford_6dof', label: 'Stanford' },
  { id: 'puma_6r', label: 'PUMA 6R' },
];

export function RobotKinematicsPanel() {
  const { mechRobot, updateMechRobot, observations, recordObservation } = useLab();
  const [ikStatusMsg, setIkStatusMsg] = useState<{ reachable: boolean; text: string } | null>(null);

  const fk = solveForwardKinematics(mechRobot.rows);

  const selectPreset = (presetId: RobotPresetId) => {
    const spec = ROBOT_DH_PRESETS[presetId];
    const nextRows = structuredClone(spec.rows);
    const nextFk = solveForwardKinematics(nextRows);
    setIkStatusMsg(null);
    updateMechRobot({
      presetId,
      rows: nextRows,
      ikTarget: {
        x: Number(nextFk.endEffectorPos[0].toFixed(3)),
        y: Number(nextFk.endEffectorPos[1].toFixed(3)),
        z: Number(nextFk.endEffectorPos[2].toFixed(3)),
        rollDeg: Number(nextFk.endEffectorRpyDeg[0].toFixed(1)),
        pitchDeg: Number(nextFk.endEffectorRpyDeg[1].toFixed(1)),
        yawDeg: Number(nextFk.endEffectorRpyDeg[2].toFixed(1)),
        useOrientation: nextRows.length >= 6,
      },
      animSeq: mechRobot.animSeq + 1,
    });
  };

  const patchRow = (idx: number, patch: Partial<DHRowInput>) => {
    setIkStatusMsg(null);
    updateMechRobot({
      rows: mechRobot.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    });
  };

  const runIK = () => {
    const ik = solveInverseKinematics(mechRobot.rows, {
      position: [mechRobot.ikTarget.x, mechRobot.ikTarget.y, mechRobot.ikTarget.z],
      rpyDeg: mechRobot.ikTarget.useOrientation && mechRobot.rows.length >= 6
        ? [mechRobot.ikTarget.rollDeg, mechRobot.ikTarget.pitchDeg, mechRobot.ikTarget.yawDeg]
        : undefined,
    });

    if (!ik.valid || !ik.reachable) {
      setIkStatusMsg({
        reachable: false,
        text: ik.reason ?? `Unreachable target (err ${(ik.posErrorM * 1000).toFixed(1)} mm)`,
      });
      return;
    }

    const updatedRows = mechRobot.rows.map((r, idx) => ({
      ...r,
      thetaDeg: r.jointType === 'R' ? Number(ik.jointVars[idx].toFixed(2)) : r.thetaDeg,
      dM: r.jointType === 'P' ? Number(ik.jointVars[idx].toFixed(4)) : r.dM,
    }));
    setIkStatusMsg({
      reachable: true,
      text: `IK Converged in ${ik.iterations} iters (err ${(ik.posErrorM * 1e6).toFixed(2)} µm)`,
    });
    updateMechRobot({ rows: updatedRows, animSeq: mechRobot.animSeq + 1 });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }} data-testid="panel-mech-robot">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1' }}>
          AMRD-10 · D-H KINEMATICS ({mechRobot.rows.length}-DOF)
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`btn mono ${mechRobot.showFrames ? 'btn-primary' : ''}`}
            style={{ fontSize: 9.5, padding: '2px 6px' }}
            onClick={() => updateMechRobot({ showFrames: !mechRobot.showFrames })}
          >
            Frames
          </button>
          <button
            type="button"
            className="btn mono"
            style={{ fontSize: 9.5, padding: '2px 6px' }}
            data-testid="robot-animate-btn"
            onClick={() => updateMechRobot({ animSeq: mechRobot.animSeq + 1 })}
          >
            Animate FK
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {PRESET_LIST.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`btn mono ${mechRobot.presetId === p.id ? 'btn-primary' : ''}`}
            style={{ fontSize: 9.5, padding: '2px 6px' }}
            data-testid={`robot-preset-${p.id}`}
            onClick={() => selectPreset(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Editable Denavit-Hartenberg Table */}
      <div style={{ overflowX: 'auto', border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#090d14' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }} className="mono">
          <thead>
            <tr style={{ color: 'var(--ink-mute)', borderBottom: '1px solid var(--rule-soft)', textAlign: 'left' }}>
              <th style={{ padding: '3px 5px' }}>J</th>
              <th style={{ padding: '3px 4px' }}>a(m)</th>
              <th style={{ padding: '3px 4px' }}>α(°)</th>
              <th style={{ padding: '3px 4px' }}>d(m)</th>
              <th style={{ padding: '3px 4px' }}>θ(°)</th>
              <th style={{ padding: '3px 4px', minWidth: 82 }}>Drive Var</th>
            </tr>
          </thead>
          <tbody>
            {mechRobot.rows.map((r, idx) => {
              const isRev = r.jointType === 'R';
              const minV = r.minVar ?? (isRev ? -180 : 0);
              const maxV = r.maxVar ?? (isRev ? 180 : 0.7);
              return (
                <tr key={r.id ?? idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '3px 5px', color: isRev ? '#38bdf8' : '#c084fc', fontWeight: 700 }}>
                    {idx + 1}{r.jointType}
                  </td>
                  <td style={{ padding: '2px 3px' }}>
                    <input
                      type="number"
                      step={0.02}
                      value={r.aM}
                      data-testid={`dh-a-${idx}`}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) patchRow(idx, { aM: v });
                      }}
                      style={{ width: 46, background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 3, padding: '1px 3px', fontSize: 10 }}
                    />
                  </td>
                  <td style={{ padding: '2px 3px' }}>
                    <input
                      type="number"
                      step={5}
                      value={r.alphaDeg}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) patchRow(idx, { alphaDeg: v });
                      }}
                      style={{ width: 42, background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 3, padding: '1px 3px', fontSize: 10 }}
                    />
                  </td>
                  <td style={{ padding: '2px 3px' }}>
                    <input
                      type="number"
                      step={0.02}
                      value={r.dM}
                      data-testid={`dh-d-${idx}`}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) patchRow(idx, { dM: v });
                      }}
                      style={{ width: 46, background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 3, padding: '1px 3px', fontSize: 10 }}
                    />
                  </td>
                  <td style={{ padding: '2px 3px' }}>
                    <input
                      type="number"
                      step={5}
                      value={r.thetaDeg}
                      data-testid={`dh-theta-${idx}`}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) patchRow(idx, { thetaDeg: v });
                      }}
                      style={{ width: 46, background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 3, padding: '1px 3px', fontSize: 10 }}
                    />
                  </td>
                  <td style={{ padding: '2px 4px' }}>
                    <input
                      type="range"
                      min={minV}
                      max={maxV}
                      step={isRev ? 1 : 0.01}
                      value={isRev ? r.thetaDeg : r.dM}
                      data-testid={`dh-slider-${idx}`}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        patchRow(idx, isRev ? { thetaDeg: v } : { dM: v });
                      }}
                      style={{ width: '100%' }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* FK Live Readout */}
      <div className="mono" data-testid="robot-fk-readout" style={{ fontSize: 10, padding: '5px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: fk.withinLimits ? '#22e56b' : '#ef4444' }}>
        EE = [{fk.endEffectorPos[0].toFixed(3)}, {fk.endEffectorPos[1].toFixed(3)}, {fk.endEffectorPos[2].toFixed(3)}] m · RPY=[{fk.endEffectorRpyDeg.map((v) => v.toFixed(1)).join(', ')}]°
      </div>

      {/* Inverse Kinematics Target & Solver */}
      <div style={{ padding: '6px 8px', borderRadius: 4, border: '1px solid var(--rule-soft)', background: '#0b1018', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} className="mono">
          <span style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8' }}>INVERSE KINEMATICS TARGET (m)</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {mechRobot.rows.length >= 6 && (
              <label style={{ fontSize: 9.5, color: 'var(--ink-mute)', display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={mechRobot.ikTarget.useOrientation}
                  onChange={(e) => {
                    setIkStatusMsg(null);
                    updateMechRobot({ ikTarget: { ...mechRobot.ikTarget, useOrientation: e.target.checked } });
                  }}
                />
                6-DOF RPY
              </label>
            )}
            <button type="button" className="btn btn-primary mono" style={{ fontSize: 10, padding: '2px 8px' }} data-testid="robot-ik-solve-btn" onClick={runIK}>
              Solve &amp; Move IK
            </button>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5 }} className="mono">
          {(['x', 'y', 'z'] as const).map((axis) => (
            <label key={axis} style={{ fontSize: 9.5, color: 'var(--ink-mute)', display: 'flex', alignItems: 'center', gap: 4 }}>
              {axis.toUpperCase()}:
              <input
                type="number"
                step={0.05}
                value={mechRobot.ikTarget[axis]}
                data-testid={`robot-ik-${axis}`}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '' || raw === '-') return;
                  const v = Number(raw);
                  if (Number.isFinite(v)) {
                    setIkStatusMsg(null);
                    updateMechRobot({ ikTarget: { ...mechRobot.ikTarget, [axis]: v } });
                  }
                }}
                style={{ width: '100%', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 3, padding: '2px 4px', fontSize: 10 }}
              />
            </label>
          ))}
        </div>
        {mechRobot.rows.length >= 6 && mechRobot.ikTarget.useOrientation && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5 }} className="mono">
            {([
              ['rollDeg', 'R°'],
              ['pitchDeg', 'P°'],
              ['yawDeg', 'Y°'],
            ] as const).map(([key, lbl]) => (
              <label key={key} style={{ fontSize: 9.5, color: 'var(--ink-mute)', display: 'flex', alignItems: 'center', gap: 4 }}>
                {lbl}:
                <input
                  type="number"
                  step={5}
                  value={mechRobot.ikTarget[key]}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '' || raw === '-') return;
                    const v = Number(raw);
                    if (Number.isFinite(v)) {
                      setIkStatusMsg(null);
                      updateMechRobot({ ikTarget: { ...mechRobot.ikTarget, [key]: v } });
                    }
                  }}
                  style={{ width: '100%', background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 3, padding: '2px 4px', fontSize: 10 }}
                />
              </label>
            ))}
          </div>
        )}
        {ikStatusMsg && (
          <div
            className="mono"
            data-testid="robot-ik-status"
            style={{ fontSize: 10, color: ikStatusMsg.reachable ? '#22e56b' : '#ef4444' }}
          >
            {ikStatusMsg.reachable ? 'REACHABLE: ' : 'WORKSPACE WARNING: '}
            {ikStatusMsg.text}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary mono" data-testid="mech-capture-btn" onClick={recordObservation}>
          Capture Trial ({observations.length})
        </button>
      </div>
    </div>
  );
}
