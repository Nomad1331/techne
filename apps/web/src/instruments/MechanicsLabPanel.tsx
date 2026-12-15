import {
  FRICTION_SURFACE_PRESETS,
  RESTITUTION_PRESETS,
  solveBeamReactions,
  solveBellCrankLever,
  solveCoplanarSystem,
  solveDirectCollision,
  solveInclinedFriction,
  solveJibCrane,
  solveLamiTheorem,
  solveRestitutionDrop,
  type BeamLoadInput,
  type FrictionSurfacePairId,
  type RestitutionMaterialId,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

export function MechanicsLabPanel() {
  const {
    spec,
    mechForceRig,
    mechBellCrank,
    mechJibCrane,
    mechBeam,
    mechFriction,
    mechRestitution,
    observations,
    updateMechForceRig,
    updateMechBellCrank,
    updateMechJibCrane,
    updateMechBeam,
    updateMechFriction,
    updateMechRestitution,
    recordObservation,
  } = useLab();

  if (
    spec.benchType === 'mech_force_table' ||
    spec.benchType === 'mech_force_board' ||
    spec.benchType === 'mech_nonconcurrent'
  ) {
    const sys = solveCoplanarSystem(mechForceRig.forces);
    const isLami = mechForceRig.variant === 'lami';
    const isNonConc = mechForceRig.variant === 'nonconcurrent';
    const lami =
      isLami && mechForceRig.forces.length === 3
        ? solveLamiTheorem({
            forces: [mechForceRig.forces[0], mechForceRig.forces[1], mechForceRig.forces[2]],
          })
        : null;

    const isBalanced = isLami
      ? Boolean(lami?.isBalanced)
      : mechForceRig.variant === 'concurrent'
        ? sys.resultantN <= 0.05
        : sys.inEquilibrium;

    const patchForce = (idx: number, patch: Partial<(typeof mechForceRig.forces)[number]>) => {
      const next = mechForceRig.forces.map((f, i) => (i === idx ? { ...f, ...patch } : f));
      updateMechForceRig({ forces: next });
    };

    const nextUniqueId = () => {
      const used = new Set(mechForceRig.forces.map((item) => item.id));
      for (let k = 1; k <= 12; k++) {
        if (!used.has(`F${k}`)) return `F${k}`;
      }
      return `F${Date.now()}`;
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="mech-force-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1' }}>
            {spec.shortCode} · {isLami ? 'LAMI WALL BOARD' : isNonConc ? 'PERFORATED WALL PLATE' : mechForceRig.variant === 'polygon' ? '360° POLYGON TABLE' : '360° FORCE TABLE'}
          </span>
          <span
            className="mono"
            data-testid="mech-force-status"
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: isBalanced ? '#22e56b' : '#f59e0b',
            }}
          >
            {isLami
              ? lami?.isBalanced
                ? 'LAMI BALANCED'
                : !lami?.valid
                  ? 'INVALID MAGNITUDE / ANGLE'
                  : !lami?.canEquilibrateFromAngles
                    ? 'HALF-PLANE IMPOSSIBLE'
                    : `R=${sys.resultantN.toFixed(2)}N`
              : isBalanced
                ? 'EQUILIBRIUM (PIN FREE)'
                : isNonConc && sys.resultantN < 1e-3
                  ? `MOMENT IMBALANCE ΣM=${sys.sumMomentOriginNm.toFixed(2)}N·m`
                  : `R=${sys.resultantN.toFixed(2)}N @ ${sys.resultantAngleDeg.toFixed(1)}°`}
          </span>
        </div>

        <div className="mono" style={{ fontSize: 10.5, padding: '6px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: '#cbd5e1', display: 'flex', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
          <span>ΣFₓ={sys.sumFxN.toFixed(2)}N</span>
          <span>ΣFᵧ={sys.sumFyN.toFixed(2)}N</span>
          <span>{isNonConc ? `ΣM_O=${sys.sumMomentOriginNm.toFixed(2)} N·m` : `Eq: ${sys.equilibrantN.toFixed(2)}N @ ${sys.equilibrantAngleDeg.toFixed(1)}°`}</span>
        </div>

        {isLami && lami && (
          <div className="mono" style={{ fontSize: 10, padding: '4px 8px', borderRadius: 4, background: '#070b11', border: '1px solid var(--rule-soft)', color: lami.canEquilibrateFromAngles ? '#38bdf8' : '#f87171' }} data-testid="mech-lami-ratios">
            {lami.valid && lami.canEquilibrateFromAngles
              ? `P/sin(${lami.oppositeAnglesDeg[0].toFixed(0)}°)=${lami.lamiRatiosN[0].toFixed(2)} · Q/sin(${lami.oppositeAnglesDeg[1].toFixed(0)}°)=${lami.lamiRatiosN[1].toFixed(2)} · R/sin(${lami.oppositeAnglesDeg[2].toFixed(0)}°)=${lami.lamiRatiosN[2].toFixed(2)}`
              : lami.valid
                ? 'Half-plane (>180° empty sector) — forces cannot balance around ring'
                : lami.reason}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 225, overflowY: 'auto' }}>
          {mechForceRig.forces.map((f, idx) => (
            <div
              key={f.id}
              style={{ padding: '5px 8px', borderRadius: 4, border: '1px solid var(--rule-soft)', background: '#0b1018', display: 'flex', flexDirection: 'column', gap: 4 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} className="mono">
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#e2e8f0' }}>
                  {f.label} · {f.magnitudeN.toFixed(1)} N @ {f.angleDeg.toFixed(1)}°
                </span>
                {!isLami && mechForceRig.forces.length > 2 && (
                  <button
                    type="button"
                    className="btn mono"
                    style={{ fontSize: 9.5, padding: '1px 6px' }}
                    onClick={() => updateMechForceRig({ forces: mechForceRig.forces.filter((_, i) => i !== idx) })}
                  >
                    Remove
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: isNonConc ? '1fr 1fr 1fr 1fr' : '1fr 1fr', gap: 6 }}>
                <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                  Mag (N)
                  <input
                    type="range"
                    min={isLami ? 0.5 : 0}
                    max={40}
                    step={0.5}
                    value={f.magnitudeN}
                    data-testid={`mech-force-mag-${idx}`}
                    onChange={(e) => patchForce(idx, { magnitudeN: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </label>
                <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                  Angle (°)
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={0.5}
                    value={f.angleDeg}
                    data-testid={`mech-force-ang-${idx}`}
                    onChange={(e) => patchForce(idx, { angleDeg: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </label>
                {isNonConc && (
                  <>
                    <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                      x = {f.xM.toFixed(2)} m
                      <input
                        type="range"
                        min={0}
                        max={mechForceRig.barLengthM}
                        step={0.05}
                        value={f.xM}
                        data-testid={`mech-force-x-${idx}`}
                        onChange={(e) => patchForce(idx, { xM: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </label>
                    <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                      y = {f.yM.toFixed(2)} m
                      <input
                        type="range"
                        min={-0.25}
                        max={0.25}
                        step={0.05}
                        value={f.yM}
                        data-testid={`mech-force-y-${idx}`}
                        onChange={(e) => patchForce(idx, { yM: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </label>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
          {!isLami && mechForceRig.forces.length < 6 ? (
            <button
              type="button"
              className="btn mono"
              style={{ fontSize: 10.5 }}
              onClick={() => {
                const newId = nextUniqueId();
                updateMechForceRig({
                  forces: [
                    ...mechForceRig.forces,
                    {
                      id: newId,
                      label: newId,
                      magnitudeN: 8,
                      angleDeg: 45,
                      xM: 0.5,
                      yM: 0,
                    },
                  ],
                });
              }}
            >
              + Add Force
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn-primary mono" data-testid="mech-capture-btn" onClick={recordObservation}>
            Capture Trial ({observations.length})
          </button>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_bell_crank') {
    const res = solveBellCrankLever({
      loads: mechBellCrank.loads,
      springArmLengthM: mechBellCrank.springArmLengthM,
      springTensionN: mechBellCrank.springTensionN,
      leverAngleDeg: mechBellCrank.leverAngleDeg,
    });
    const patchLoad = (idx: number, patch: Partial<(typeof mechBellCrank.loads)[number]>) => {
      updateMechBellCrank({
        loads: mechBellCrank.loads.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
      });
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="mech-bell-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1' }}>
            AMRD-05 · BELL CRANK LEVER
          </span>
          <span className="mono" data-testid="mech-bell-status" style={{ fontSize: 11, fontWeight: 700, color: res.isBalanced ? '#22e56b' : '#f59e0b' }}>
            {res.isBalanced ? 'LEVEL (0.0°)' : `TILT ${res.tiltDeg.toFixed(1)}°`}
          </span>
        </div>

        <div className="mono" style={{ fontSize: 10.5, padding: '6px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: '#cbd5e1' }}>
          Load Moment = {res.loadMomentNm.toFixed(2)} N·m · Req T = {res.requiredSpringTensionN.toFixed(2)} N · Err = {res.percentError.toFixed(1)}%
        </div>

        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)' }}>
          Spring Balance Tension = {mechBellCrank.springTensionN.toFixed(1)} N
          <input
            type="range"
            min={0}
            max={60}
            step={0.5}
            value={mechBellCrank.springTensionN}
            data-testid="mech-bell-tension-slider"
            onChange={(e) => updateMechBellCrank({ springTensionN: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <label className="mono" style={{ fontSize: 10, color: 'var(--ink-mute)' }}>
            Arm Angle α = {mechBellCrank.leverAngleDeg}°
            <input
              type="range"
              min={60}
              max={120}
              step={5}
              value={mechBellCrank.leverAngleDeg}
              data-testid="mech-bell-angle-slider"
              onChange={(e) => updateMechBellCrank({ leverAngleDeg: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </label>
          <label className="mono" style={{ fontSize: 10, color: 'var(--ink-mute)' }}>
            Spring Arm L₂ = {mechBellCrank.springArmLengthM.toFixed(2)} m
            <input
              type="range"
              min={0.15}
              max={0.4}
              step={0.01}
              value={mechBellCrank.springArmLengthM}
              onChange={(e) => updateMechBellCrank({ springArmLengthM: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </label>
        </div>

        {mechBellCrank.loads.map((ld, idx) => {
          const grams = Math.round(((ld.weightN / 9.81) * 1000) / 50) * 50;
          return (
            <div key={ld.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '5px 7px', border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#0b1018' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                  {ld.id}: {ld.weightN.toFixed(1)} N (~{grams}g)
                  <input
                    type="range"
                    min={0.5}
                    max={40}
                    step={0.5}
                    value={ld.weightN}
                    onChange={(e) => patchLoad(idx, { weightN: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </label>
                <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                  Notch r = {(ld.distanceM * 100).toFixed(0)} cm ({ld.distanceM.toFixed(2)}m)
                  <input
                    type="range"
                    min={0.05}
                    max={0.4}
                    step={0.01}
                    value={ld.distanceM}
                    onChange={(e) => patchLoad(idx, { distanceM: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </label>
              </div>
              <div style={{ display: 'flex', gap: 4 }} className="mono">
                {[0.5, 1.0, 2.0].map((dN, k) => (
                  <button
                    key={dN}
                    type="button"
                    className="btn mono"
                    style={{ fontSize: 9, padding: '1px 5px' }}
                    onClick={() => patchLoad(idx, { weightN: Math.min(40, Number((ld.weightN + dN).toFixed(1))) })}
                  >
                    +{[50, 100, 200][k]}g
                  </button>
                ))}
                <button
                  type="button"
                  className="btn mono"
                  style={{ fontSize: 9, padding: '1px 5px' }}
                  onClick={() => patchLoad(idx, { weightN: Math.max(0.5, Number((ld.weightN - 1.0).toFixed(1))) })}
                >
                  -100g
                </button>
              </div>
            </div>
          );
        })}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 10, color: 'var(--ink-mute)' }}>
            Fulcrum R = {res.fulcrumResultantN.toFixed(1)} N
          </span>
          <button type="button" className="btn btn-primary mono" data-testid="mech-capture-btn" onClick={recordObservation}>
            Capture Trial ({observations.length})
          </button>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_jib_crane') {
    const res = solveJibCrane(mechJibCrane);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="mech-jib-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1' }}>
            AMRD-06 · JIB CRANE RIG
          </span>
          <span className="mono" data-testid="mech-jib-status" style={{ fontSize: 11, fontWeight: 700, color: res.valid ? '#22e56b' : '#ef4444' }}>
            {res.valid ? `C=${res.jibCompressionN.toFixed(1)}N · T=${res.tieTensionN.toFixed(1)}N` : 'INVALID TRIANGLE'}
          </span>
        </div>

        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)' }}>
          Hanging Load W = {mechJibCrane.loadN.toFixed(0)} N
          <input
            type="range"
            min={10}
            max={120}
            step={5}
            value={mechJibCrane.loadN}
            data-testid="mech-jib-load-slider"
            onChange={(e) => updateMechJibCrane({ loadN: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Post H={mechJibCrane.postHeightM.toFixed(2)}m
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={mechJibCrane.postHeightM}
              onChange={(e) => updateMechJibCrane({ postHeightM: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </label>
          <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Jib L={mechJibCrane.jibLengthM.toFixed(2)}m
            <input
              type="range"
              min={0.8}
              max={2.0}
              step={0.05}
              value={mechJibCrane.jibLengthM}
              onChange={(e) => updateMechJibCrane({ jibLengthM: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </label>
          <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Tie L={mechJibCrane.tieLengthM.toFixed(2)}m
            <input
              type="range"
              min={0.4}
              max={2.8}
              step={0.05}
              value={mechJibCrane.tieLengthM}
              data-testid="mech-jib-tie-slider"
              onChange={(e) => updateMechJibCrane({ tieLengthM: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </label>
        </div>

        <div className="mono" style={{ fontSize: 10.5, padding: '6px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: '#cbd5e1' }}>
          {res.valid
            ? `Boom (-Comp): ${res.jibSignedForceN.toFixed(1)} N  |  Tie (+Tens): +${res.tieSignedForceN.toFixed(1)} N  |  θ_jib=${res.jibAngleFromHorizDeg.toFixed(1)}°`
            : res.reason}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary mono" disabled={!res.valid} data-testid="mech-capture-btn" onClick={recordObservation}>
            Capture Trial ({observations.length})
          </button>
        </div>
      </div>
    );
  }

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
    const sol = solveBeamReactions(mechBeam.lengthM, supports, loads);

    const patchLoad = (idx: number, patch: Partial<(typeof mechBeam.pointLoads)[number]>) => {
      updateMechBeam({
        pointLoads: mechBeam.pointLoads.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
      });
    };

    const isCmScale = mechBeam.lengthM <= 1.25;
    const fmtPos = (xM: number) => {
      if (!isCmScale) return `${xM.toFixed(1)} m`;
      const cm = Math.round((xM - mechBeam.lengthM * 0.5) * 100);
      return `${cm >= 0 ? `+${cm}` : cm} cm (${xM.toFixed(2)}m)`;
    };
    const supAMax = isCmScale ? Number((mechBeam.lengthM * 0.45).toFixed(2)) : 2.5;
    const supBMin = isCmScale ? Number((mechBeam.lengthM * 0.55).toFixed(2)) : 3.0;
    const supStep = isCmScale ? 0.05 : 0.5;
    const loadMaxN = isCmScale ? 25 : 120;
    const loadStepN = isCmScale ? 0.5 : 5;
    const loadXMin = isCmScale ? 0 : 0.5;
    const loadXMax = isCmScale ? mechBeam.lengthM : 5.5;
    const loadXStep = isCmScale ? 0.01 : 0.5;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }} data-testid="mech-beam-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1' }}>
            {isCmScale ? 'AMRD-07 · 100cm BEAM BALANCES' : 'AMRD-07 · BEAM SUPPORT REACTIONS'}
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`btn mono ${!isCant ? 'btn-primary' : ''}`}
              style={{ fontSize: 10, padding: '2px 7px' }}
              data-testid="mech-beam-simply"
              onClick={() => updateMechBeam({ supportStyle: 'simply_supported' })}
            >
              2-Support
            </button>
            <button
              type="button"
              className={`btn mono ${isCant ? 'btn-primary' : ''}`}
              style={{ fontSize: 10, padding: '2px 7px' }}
              data-testid="mech-beam-cantilever"
              onClick={() => updateMechBeam({ supportStyle: 'cantilever' })}
            >
              Cantilever
            </button>
            <button
              type="button"
              className={`btn mono ${mechBeam.udlEnabled ? 'btn-primary' : ''}`}
              style={{ fontSize: 10, padding: '2px 7px' }}
              data-testid="mech-beam-udl-toggle"
              onClick={() => updateMechBeam({ udlEnabled: !mechBeam.udlEnabled })}
            >
              UDL/UVL
            </button>
          </div>
        </div>

        <div className="mono" data-testid="mech-beam-readout" style={{ fontSize: 10.5, padding: '5px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: sol.valid ? '#22e56b' : '#ef4444' }}>
          {!sol.valid
            ? sol.reason
            : isCant
              ? `Wall: R_y=${sol.supports[0].ryN.toFixed(1)} N · M_wall=${sol.supports[0].momentNm.toFixed(2)} N·m`
              : `R_A=${sol.supports[0].ryN.toFixed(1)} N · R_B=${sol.supports[1].ryN.toFixed(1)} N · M_max=${sol.maxAbsMomentNm.toFixed(2)} N·m`}
        </div>

        {!isCant && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              Dial A = {fmtPos(mechBeam.supportAXM)}
              <input
                type="range"
                min={0}
                max={supAMax}
                step={supStep}
                value={mechBeam.supportAXM}
                onChange={(e) => updateMechBeam({ supportAXM: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              Dial B = {fmtPos(mechBeam.supportBXM)}
              <input
                type="range"
                min={supBMin}
                max={mechBeam.lengthM}
                step={supStep}
                value={mechBeam.supportBXM}
                onChange={(e) => updateMechBeam({ supportBXM: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
          </div>
        )}

        {mechBeam.pointLoads.map((p, idx) => {
          const grams = Math.round(((p.magnitudeN / 9.81) * 1000) / 50) * 50;
          return (
            <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '4px 6px', border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#0b1018' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                  {p.id} = {p.magnitudeN.toFixed(1)} N (~{grams}g)
                  <input
                    type="range"
                    min={0}
                    max={loadMaxN}
                    step={loadStepN}
                    value={p.magnitudeN}
                    onChange={(e) => patchLoad(idx, { magnitudeN: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </label>
                <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
                  Pos = {fmtPos(p.xM)}
                  <input
                    type="range"
                    min={loadXMin}
                    max={loadXMax}
                    step={loadXStep}
                    value={p.xM}
                    data-testid={`mech-beam-x-${idx}`}
                    onChange={(e) => patchLoad(idx, { xM: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </label>
              </div>
              {isCmScale && (
                <div style={{ display: 'flex', gap: 4 }} className="mono">
                  {[0.5, 1.0, 2.0].map((dN, k) => (
                    <button
                      key={dN}
                      type="button"
                      className="btn mono"
                      style={{ fontSize: 9, padding: '1px 5px' }}
                      onClick={() => patchLoad(idx, { magnitudeN: Math.min(loadMaxN, Number((p.magnitudeN + dN).toFixed(1))) })}
                    >
                      +{[50, 100, 200][k]}g
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn mono"
                    style={{ fontSize: 9, padding: '1px 5px' }}
                    onClick={() => patchLoad(idx, { magnitudeN: Math.max(0, Number((p.magnitudeN - 1.0).toFixed(1))) })}
                  >
                    -100g
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {mechBeam.udlEnabled && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              w₁ = {mechBeam.udlStartNpm} N/m
              <input
                type="range"
                min={0}
                max={isCmScale ? 40 : 80}
                step={isCmScale ? 2 : 5}
                value={mechBeam.udlStartNpm}
                onChange={(e) => updateMechBeam({ udlStartNpm: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              w₂ = {mechBeam.udlEndNpm} N/m
              <input
                type="range"
                min={0}
                max={isCmScale ? 40 : 80}
                step={isCmScale ? 2 : 5}
                value={mechBeam.udlEndNpm}
                onChange={(e) => updateMechBeam({ udlEndNpm: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary mono" disabled={!sol.valid} data-testid="mech-capture-btn" onClick={recordObservation}>
            Capture Trial ({observations.length})
          </button>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_friction') {
    const res = solveInclinedFriction(mechFriction);
    const surfaces: FrictionSurfacePairId[] = ['wood_wood', 'steel_wood', 'brass_steel', 'glass_glass'];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="mech-friction-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1' }}>
            AMRD-08 · INCLINED FRICTION PLANE
          </span>
          <span
            className="mono"
            data-testid="mech-friction-state"
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: res.motionState === 'STATIC' ? '#22e56b' : res.motionState === 'SLIPPING_UP' ? '#38bdf8' : '#f59e0b',
            }}
          >
            {res.motionState} ({res.accelerationMps2.toFixed(2)} m/s²)
          </span>
        </div>

        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {surfaces.map((id) => {
            const p = FRICTION_SURFACE_PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                className={`btn mono ${mechFriction.surfaceId === id ? 'btn-primary' : ''}`}
                style={{ fontSize: 10, padding: '2px 7px' }}
                data-testid={`mech-fric-surface-${id}`}
                onClick={() => updateMechFriction({ surfaceId: id, muStatic: p.muStatic, muKinetic: p.muKinetic })}
              >
                {id.replace('_', '/')} (μₛ={p.muStatic})
              </button>
            );
          })}
        </div>

        <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)' }}>
          Ramp Incline θ = {mechFriction.inclineDeg.toFixed(1)}° (Repose {res.angleOfReposeDeg.toFixed(1)}°)
          <input
            type="range"
            min={0}
            max={60}
            step={0.5}
            value={mechFriction.inclineDeg}
            data-testid="mech-fric-angle-slider"
            onChange={(e) => updateMechFriction({ inclineDeg: Number(e.target.value) })}
            style={{ width: '100%' }}
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Block Mass = {mechFriction.blockMassKg.toFixed(1)} kg
            <input
              type="range"
              min={0.5}
              max={5.0}
              step={0.1}
              value={mechFriction.blockMassKg}
              onChange={(e) => updateMechFriction({ blockMassKg: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </label>
          <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
            Pulley Pan = {mechFriction.panMassKg.toFixed(2)} kg
            <input
              type="range"
              min={0}
              max={4.0}
              step={0.05}
              value={mechFriction.panMassKg}
              data-testid="mech-fric-pan-slider"
              onChange={(e) => updateMechFriction({ panMassKg: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </label>
        </div>

        <div className="mono" style={{ fontSize: 10.5, padding: '5px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: '#cbd5e1' }}>
          N={res.normalForceN.toFixed(2)}N · f_lim={res.limitingFrictionN.toFixed(2)}N · Impending Up-Pan={res.impendingUpwardPanMassKg.toFixed(2)} kg
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary mono" data-testid="mech-capture-btn" onClick={recordObservation}>
            Capture Trial ({observations.length})
          </button>
        </div>
      </div>
    );
  }

  // AMRD-09 Coefficient of Restitution Drop & Collision Rig
  const mats: RestitutionMaterialId[] = ['steel_steel', 'glass_marble', 'rubber_steel', 'brass_wood', 'putty'];
  const dr = solveRestitutionDrop({
    materialId: mechRestitution.materialId,
    restitutionE: mechRestitution.restitutionE,
    dropHeightM: mechRestitution.dropHeightM,
    bounceCount: 3,
  });
  const col = solveDirectCollision({
    m1Kg: mechRestitution.m1Kg,
    u1Mps: mechRestitution.u1Mps,
    m2Kg: mechRestitution.m2Kg,
    u2Mps: mechRestitution.u2Mps,
    restitutionE: mechRestitution.restitutionE,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="mech-restitution-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1' }}>
          AMRD-09 · RESTITUTION RIG
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`btn mono ${mechRestitution.mode === 'drop' ? 'btn-primary' : ''}`}
            style={{ fontSize: 10, padding: '2px 7px' }}
            data-testid="mech-rest-mode-drop"
            onClick={() => updateMechRestitution({ mode: 'drop', dropSeq: mechRestitution.dropSeq + 1 })}
          >
            Drop Anvil
          </button>
          <button
            type="button"
            className={`btn mono ${mechRestitution.mode === 'collision' ? 'btn-primary' : ''}`}
            style={{ fontSize: 10, padding: '2px 7px' }}
            data-testid="mech-rest-mode-collision"
            onClick={() => updateMechRestitution({ mode: 'collision', dropSeq: mechRestitution.dropSeq + 1 })}
          >
            1D Impact
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {mats.map((id) => {
          const specMat = RESTITUTION_PRESETS[id];
          return (
            <button
              key={id}
              type="button"
              className={`btn mono ${mechRestitution.materialId === id ? 'btn-primary' : ''}`}
              style={{ fontSize: 10, padding: '2px 6px' }}
              data-testid={`mech-rest-mat-${id}`}
              onClick={() =>
                updateMechRestitution({
                  materialId: id,
                  restitutionE: specMat.restitutionE,
                  dropSeq: mechRestitution.dropSeq + 1,
                })
              }
            >
              {id.split('_')[0]} (e={specMat.restitutionE})
            </button>
          );
        })}
      </div>

      {mechRestitution.mode === 'drop' ? (
        <>
          <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)' }}>
            Initial Drop Height h₁ = {mechRestitution.dropHeightM.toFixed(2)} m
            <input
              type="range"
              min={0.3}
              max={1.8}
              step={0.05}
              value={mechRestitution.dropHeightM}
              data-testid="mech-rest-height-slider"
              onChange={(e) =>
                updateMechRestitution({
                  dropHeightM: Number(e.target.value),
                  dropSeq: mechRestitution.dropSeq + 1,
                })
              }
              style={{ width: '100%' }}
            />
          </label>
          <div className="mono" data-testid="mech-rest-readout" style={{ fontSize: 10.5, padding: '5px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: '#22e56b' }}>
            h₂ = {dr.firstReboundHeightM.toFixed(3)} m · e = √(h₂/h₁) = {dr.restitutionE.toFixed(2)} · Loss = {(dr.energyLossFraction * 100).toFixed(1)}%
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
            <button
              type="button"
              className="btn mono"
              data-testid="mech-rest-drop-btn"
              onClick={() => updateMechRestitution({ dropSeq: mechRestitution.dropSeq + 1 })}
            >
              Release & Drop Sphere
            </button>
            <button type="button" className="btn btn-primary mono" data-testid="mech-capture-btn" onClick={recordObservation}>
              Capture Trial ({observations.length})
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              m₁ = {mechRestitution.m1Kg.toFixed(1)} kg
              <input
                type="range"
                min={0.5}
                max={5.0}
                step={0.1}
                value={mechRestitution.m1Kg}
                data-testid="mech-rest-m1-slider"
                onChange={(e) => updateMechRestitution({ m1Kg: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              m₂ = {mechRestitution.m2Kg.toFixed(1)} kg
              <input
                type="range"
                min={0.5}
                max={5.0}
                step={0.1}
                value={mechRestitution.m2Kg}
                data-testid="mech-rest-m2-slider"
                onChange={(e) => updateMechRestitution({ m2Kg: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              u₁ = {mechRestitution.u1Mps.toFixed(1)} m/s
              <input
                type="range"
                min={0.5}
                max={5.0}
                step={0.1}
                value={mechRestitution.u1Mps}
                data-testid="mech-rest-u1-slider"
                onChange={(e) => updateMechRestitution({ u1Mps: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
            <label className="mono" style={{ fontSize: 9.5, color: 'var(--ink-mute)' }}>
              u₂ = {mechRestitution.u2Mps.toFixed(1)} m/s
              <input
                type="range"
                min={-3.0}
                max={2.0}
                step={0.1}
                value={mechRestitution.u2Mps}
                data-testid="mech-rest-u2-slider"
                onChange={(e) => updateMechRestitution({ u2Mps: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </label>
          </div>
          <div className="mono" data-testid="mech-rest-readout" style={{ fontSize: 10.5, padding: '5px 8px', borderRadius: 4, background: '#090d14', border: '1px solid var(--rule-soft)', color: col.valid ? '#38bdf8' : '#ef4444' }}>
            {col.valid
              ? `Post: v₁=${col.v1Mps.toFixed(2)} m/s · v₂=${col.v2Mps.toFixed(2)} m/s · ΔK=${col.kineticEnergyLostJ.toFixed(2)} J`
              : col.reason}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
            <button
              type="button"
              className="btn mono"
              data-testid="mech-rest-collision-replay"
              onClick={() => updateMechRestitution({ dropSeq: mechRestitution.dropSeq + 1 })}
            >
              Replay 1D Impact
            </button>
            <button type="button" className="btn btn-primary mono" disabled={!col.valid} data-testid="mech-capture-btn" onClick={recordObservation}>
              Capture Trial ({observations.length})
            </button>
          </div>
        </>
      )}
    </div>
  );
}
