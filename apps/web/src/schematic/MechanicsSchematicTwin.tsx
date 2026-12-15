import {
  evaluateBeamAlgorithmParity,
  evaluateVectorAlgorithmParity,
  solveBeamReactions,
  solveBellCrankLever,
  solveCoplanarSystem,
  solveDirectCollision,
  solveForwardKinematics,
  solveInclinedFriction,
  solveJibCrane,
  solveLamiTheorem,
  solveRestitutionDrop,
  type BeamLoadInput,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

const FORCE_PALETTE = ['#38bdf8', '#f59e0b', '#22e56b', '#c084fc', '#ef4444', '#facc15'];

function ArrowLine({
  x1,
  y1,
  x2,
  y2,
  color,
  width = 2,
  dashed = false,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width?: number;
  dashed?: boolean;
}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return null;
  const ux = dx / len;
  const uy = dy / len;
  const h = Math.min(7, len * 0.35);
  const wx = -uy * (h * 0.52);
  const wy = ux * (h * 0.52);
  const bx = x2 - ux * h;
  const by = y2 - uy * h;
  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dashed ? '4 3' : undefined}
      />
      <polygon points={`${x2},${y2} ${bx + wx},${by + wy} ${bx - wx},${by - wy}`} fill={color} />
    </g>
  );
}

/**
 * Synchronized 2D engineering Free Body Diagrams, Force Polygons, SFD/BMD curves,
 * Inclined Plane FBDs, and Restitution Decay charts for AMRD-01..09.
 */
export function MechanicsSchematicTwin() {
  const {
    spec,
    mechForceRig,
    mechBellCrank,
    mechJibCrane,
    mechBeam,
    mechFriction,
    mechRestitution,
    mechRobot,
    mechCodeVector,
    mechCodeBeam,
  } = useLab();

  if (spec.benchType === 'mech_force_table' || spec.benchType === 'mech_force_board') {
    const sys = solveCoplanarSystem(mechForceRig.forces);
    const isLami = mechForceRig.variant === 'lami';
    const isPoly = mechForceRig.variant === 'polygon';
    const lami =
      isLami && mechForceRig.forces.length === 3
        ? solveLamiTheorem({
            forces: [mechForceRig.forces[0], mechForceRig.forces[1], mechForceRig.forces[2]],
          })
        : null;

    const cx = isPoly ? 102 : 122;
    const cy = 88;
    const maxMag = Math.max(12, ...mechForceRig.forces.map((f) => f.magnitudeN));
    const vecScale = 58 / maxMag;
    const isBalanced = isLami
      ? Boolean(lami?.isBalanced)
      : mechForceRig.variant === 'concurrent'
        ? sys.resultantN <= 0.05
        : sys.inEquilibrium;

    // Fit polygon cleanly on right pane [235..405, 20..150]
    let minPx = 0, maxPx = 0, minPy = 0, maxPy = 0;
    for (const v of sys.polygonVertices) {
      minPx = Math.min(minPx, v.xN);
      maxPx = Math.max(maxPx, v.xN);
      minPy = Math.min(minPy, -v.yN);
      maxPy = Math.max(maxPy, -v.yN);
    }
    const span = Math.max(8, maxPx - minPx, maxPy - minPy);
    const polyScale = 112 / span;
    const polyOx = 320 - ((minPx + maxPx) * 0.5) * polyScale;
    const polyOy = 86 - ((minPy + maxPy) * 0.5) * polyScale;

    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          <circle cx={cx} cy={cy} r={60} fill="none" stroke="#1e293b" strokeDasharray="3 3" />
          <line x1={cx - 64} y1={cy} x2={cx + 64} y2={cy} stroke="#1e293b" />
          <line x1={cx} y1={cy - 64} x2={cx} y2={cy + 64} stroke="#1e293b" />

          {mechForceRig.forces.map((f, idx) => {
            if (f.magnitudeN <= 1e-4) return null;
            const rad = (f.angleDeg * Math.PI) / 180;
            const ex = cx + Math.cos(rad) * f.magnitudeN * vecScale;
            const ey = cy - Math.sin(rad) * f.magnitudeN * vecScale;
            const col = FORCE_PALETTE[idx % FORCE_PALETTE.length];
            return (
              <g key={f.id}>
                <ArrowLine x1={cx} y1={cy} x2={ex} y2={ey} color={col} width={2.2} />
                <text x={ex + Math.cos(rad) * 10} y={ey - Math.sin(rad) * 10} textAnchor="middle" fill={col} fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
                  {f.label}
                </text>
              </g>
            );
          })}
          {!isBalanced && (
            <ArrowLine
              x1={cx}
              y1={cy}
              x2={cx + Math.cos((sys.resultantAngleDeg * Math.PI) / 180) * Math.min(60, sys.resultantN * vecScale)}
              y2={cy - Math.sin((sys.resultantAngleDeg * Math.PI) / 180) * Math.min(60, sys.resultantN * vecScale)}
              color="#ef4444"
              width={2}
              dashed
            />
          )}

          {isPoly ? (
            <g>
              <rect x={222} y={14} width={196} height={140} rx={4} fill="#0a0f18" stroke="#1e293b" />
              {sys.polygonVertices.slice(0, -1).map((v0, i) => {
                const v1 = sys.polygonVertices[i + 1];
                return (
                  <ArrowLine
                    key={i}
                    x1={polyOx + v0.xN * polyScale}
                    y1={polyOy - v0.yN * polyScale}
                    x2={polyOx + v1.xN * polyScale}
                    y2={polyOy - v1.yN * polyScale}
                    color={FORCE_PALETTE[i % FORCE_PALETTE.length]}
                    width={2.2}
                  />
                );
              })}
              {sys.closureGapN > 0.05 && sys.polygonVertices.length > 1 && (
                <ArrowLine
                  x1={polyOx}
                  y1={polyOy}
                  x2={polyOx + sys.polygonVertices[sys.polygonVertices.length - 1].xN * polyScale}
                  y2={polyOy - sys.polygonVertices[sys.polygonVertices.length - 1].yN * polyScale}
                  color="#ef4444"
                  width={1.8}
                  dashed
                />
              )}
              <text x={320} y={26} textAnchor="middle" fill="#94a3b8" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">TIP-TO-TAIL POLYGON</text>
            </g>
          ) : (
            <g>
              <rect x={222} y={20} width={194} height={130} rx={4} fill="#0a0f18" stroke="#1e293b" />
              <text x={234} y={40} fill="#94a3b8" fontSize={9} fontFamily="IBM Plex Mono, monospace">
                {isLami ? "LAMI'S THEOREM CHECK" : 'ORTHOGONAL RESOLUTION'}
              </text>
              <text x={234} y={62} fill="#e2e8f0" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                ΣFx = {sys.sumFxN.toFixed(2)} N
              </text>
              <text x={234} y={80} fill="#e2e8f0" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                ΣFy = {sys.sumFyN.toFixed(2)} N
              </text>
              <text x={234} y={102} fill={isBalanced ? '#22e56b' : '#f59e0b'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                |R| = {sys.resultantN.toFixed(2)} N
              </text>
              {isLami && (
                <text x={234} y={124} fill={lami?.isBalanced ? '#22e56b' : '#f87171'} fontSize={8.8} fontFamily="IBM Plex Mono, monospace">
                  {!lami?.valid
                    ? 'Invalid (<0N or collinear)'
                    : lami.canEquilibrateFromAngles
                      ? `Dev ${(lami.maxRelativeDeviation * 100).toFixed(1)}% · Mean ${lami.meanRatioN.toFixed(1)}N`
                      : 'HALF-PLANE (>180° GAP)'}
                </text>
              )}
            </g>
          )}

          <text x={215} y={170} textAnchor="middle" fill={isBalanced ? '#22e56b' : '#cbd5e1'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            {isLami && lami?.valid && !lami.canEquilibrateFromAngles
              ? 'HALF-PLANE IMPOSSIBLE · PIN COLLISION'
              : isBalanced
                ? 'PIN CLEAR · STATIC EQUILIBRIUM'
                : `Net R=${sys.resultantN.toFixed(2)}N @ ${sys.resultantAngleDeg.toFixed(1)}°`}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>{isPoly ? '2D Vector Polygon Twin' : isLami ? "Lami's Theorem FBD" : 'Polar Resolved Parts FBD'}</span>
          <span>{mechForceRig.forces.length} active forces</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_nonconcurrent') {
    const sys = solveCoplanarSystem(mechForceRig.forces);
    const halfL = mechForceRig.barLengthM * 0.5;
    const sumMc = mechForceRig.forces.reduce((acc, f) => {
      const r = (f.angleDeg * Math.PI) / 180;
      return acc + ((f.xM - halfL) * f.magnitudeN * Math.sin(r) - f.yM * f.magnitudeN * Math.cos(r));
    }, 0);
    const tiltDeg = sys.inEquilibrium ? 0 : Math.max(-10, Math.min(10, -sumMc * 2.2));
    // Render Rectangular Perforated Hanging Plate (img3)
    const pX = 140;
    const pY = 58;
    const pW = 150;
    const pH = 60;
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Corner board pulleys */}
          <circle cx={42} cy={20} r={8} fill="none" stroke="#38bdf8" strokeWidth={1.6} />
          <circle cx={388} cy={20} r={8} fill="none" stroke="#f59e0b" strokeWidth={1.6} />
          <g transform={`rotate(${tiltDeg} 215 88)`}>
            <rect x={pX} y={pY} width={pW} height={pH} rx={2} fill="#1e293b" stroke="#94a3b8" strokeWidth={1.6} />
            {[
              [pX + 12, pY + 10],
              [pX + pW - 12, pY + 10],
              [pX + pW * 0.5, pY + pH - 10],
              [pX + pW * 0.25, pY + pH - 10],
              [pX + pW * 0.75, pY + pH - 10],
            ].map(([hx, hy], k) => (
              <circle key={k} cx={hx} cy={hy} r={2.5} fill="#0f172a" stroke="#d97706" strokeWidth={1} />
            ))}
            {mechForceRig.forces.map((f, i) => {
              if (f.magnitudeN <= 1e-4) return null;
              const x = pX + (f.xM / Math.max(0.4, mechForceRig.barLengthM)) * pW;
              const y = pY + pH * 0.5 - (f.yM / 0.2) * (pH * 0.34);
              const rad = (f.angleDeg * Math.PI) / 180;
              const dx = Math.cos(rad) * Math.min(42, Math.max(18, f.magnitudeN * 1.8));
              const dy = -Math.sin(rad) * Math.min(42, Math.max(18, f.magnitudeN * 1.8));
              const col = FORCE_PALETTE[i % FORCE_PALETTE.length];
              return (
                <g key={f.id}>
                  <ArrowLine x1={x} y1={y} x2={x + dx} y2={y + dy} color={col} width={2} />
                  <text x={x + dx} y={dy >= 0 ? y + dy + 11 : y + dy - 5} textAnchor="middle" fill={col} fontSize={7.8} fontFamily="IBM Plex Mono, monospace">
                    {f.id}
                  </text>
                </g>
              );
            })}
          </g>
          <text x={215} y={170} textAnchor="middle" fill={sys.inEquilibrium ? '#22e56b' : '#f59e0b'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            ΣFx={sys.sumFxN.toFixed(2)}N · ΣFy={sys.sumFyN.toFixed(2)}N · ΣM_O={sys.sumMomentOriginNm.toFixed(2)}N·m
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Perforated Hanging Plate FBD</span>
          <span>{sys.inEquilibrium ? 'BALANCED' : 'UNBALANCED'}</span>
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
    const pivX = 195;
    const pivY = 104;
    // Match img1: Horizontal arm extends RIGHT (+X), spring pulls LEFT (-X); negative tilt drops right arm down (+SVG y)
    const tiltSvgRad = (-res.tiltDeg * Math.PI) / 180;
    const springArmAngRad = tiltSvgRad - ((mechBellCrank.leverAngleDeg - 90) * Math.PI) / 180;
    const spPxLen = Math.max(36, Math.min(82, mechBellCrank.springArmLengthM * 200));
    const hTipX = pivX + 140 * Math.cos(tiltSvgRad);
    const hTipY = pivY + 140 * Math.sin(tiltSvgRad);
    const spHookX = pivX + spPxLen * Math.sin(springArmAngRad);
    const spHookY = pivY - spPxLen * Math.cos(springArmAngRad);

    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          <line x1={pivX} y1={pivY} x2={hTipX} y2={hTipY} stroke="#cbd5e1" strokeWidth={5} />
          <line x1={pivX} y1={pivY} x2={spHookX} y2={spHookY} stroke="#cbd5e1" strokeWidth={5} />
          {/* Downward weight vectors remain STRICTLY vertical under gravity */}
          {mechBellCrank.loads.map((ld, idx) => {
            if (ld.weightN <= 1e-4) return null;
            const rPx = Math.max(14, Math.min(132, ld.distanceM * 320));
            const ax = pivX + rPx * Math.cos(tiltSvgRad);
            const ay = pivY + rPx * Math.sin(tiltSvgRad);
            const arrowLen = 22 + (idx % 2) * 8;
            return (
              <g key={ld.id}>
                <ArrowLine x1={ax} y1={ay + 3} x2={ax} y2={ay + arrowLen} color={FORCE_PALETTE[idx]} width={2} />
                <text x={ax} y={Math.min(156, ay + arrowLen + 10)} textAnchor="middle" fill={FORCE_PALETTE[idx]} fontSize={8} fontFamily="IBM Plex Mono, monospace">{ld.weightN}N</text>
              </g>
            );
          })}
          {/* Horizontal spring pull pulls LEFT from vertical arm toward handwheel */}
          <ArrowLine x1={spHookX - 4} y1={spHookY} x2={spHookX - 76} y2={spHookY} color="#22e56b" width={2.2} />
          <text x={spHookX - 84} y={spHookY + 3} textAnchor="end" fill="#22e56b" fontSize={9} fontFamily="IBM Plex Mono, monospace">T={mechBellCrank.springTensionN.toFixed(1)}N</text>
          <circle cx={pivX} cy={pivY} r={5} fill="#d97706" />
          <text x={215} y={173} textAnchor="middle" fill={res.isBalanced ? '#22e56b' : '#f59e0b'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            M_load={res.loadMomentNm.toFixed(2)}N·m vs M_spring={res.springMomentNm.toFixed(2)}N·m (Tilt {res.tiltDeg.toFixed(1)}°)
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Bell Crank Moments FBD</span>
          <span>Req T = {res.requiredSpringTensionN.toFixed(2)} N</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_jib_crane') {
    const res = solveJibCrane(mechJibCrane);
    const ox = 65;
    const negApex = res.valid ? Math.max(0, -res.apexYM) : 0;
    const maxPosY = res.valid ? Math.max(mechJibCrane.postHeightM, res.apexYM) : mechJibCrane.postHeightM;
    const vSpan = Math.max(1.2, maxPosY + negApex);
    const scale = Math.min(95 / vSpan, 140 / Math.max(1.0, res.valid ? res.apexXM : mechJibCrane.jibLengthM));
    const oy = 114 - negApex * scale;
    const ax = ox;
    const ay = oy - mechJibCrane.postHeightM * scale;
    const bx = ox + (res.valid ? res.apexXM * scale : 75);
    const by = oy - (res.valid ? res.apexYM * scale : 40);
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          <line x1={ox} y1={oy} x2={ax} y2={ay} stroke="#64748b" strokeWidth={4} />
          <text x={ox - 10} y={(oy + ay) * 0.5} textAnchor="end" fill="#94a3b8" fontSize={8} fontFamily="IBM Plex Mono, monospace">H</text>
          {res.valid && (
            <>
              <line x1={ox} y1={oy} x2={bx} y2={by} stroke="#38bdf8" strokeWidth={4} />
              <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#f59e0b" strokeWidth={2.5} />
              <ArrowLine x1={bx} y1={by} x2={bx} y2={Math.min(154, by + 32)} color="#ef4444" width={2.2} />
              <text x={bx + 8} y={Math.min(150, by + 26)} fill="#ef4444" fontSize={9} fontFamily="IBM Plex Mono, monospace">W={mechJibCrane.loadN}N</text>
              <text x={(ox + bx) * 0.5 + 8} y={(oy + by) * 0.5 + 12} fill="#38bdf8" fontSize={8} fontFamily="IBM Plex Mono, monospace">C</text>
              <text x={(ax + bx) * 0.5 + 4} y={(ay + by) * 0.5 - 6} fill="#f59e0b" fontSize={8} fontFamily="IBM Plex Mono, monospace">T</text>
            </>
          )}
          <rect x={235} y={24} width={180} height={116} rx={4} fill="#0a0f18" stroke="#1e293b" />
          <text x={247} y={46} fill="#94a3b8" fontSize={9} fontFamily="IBM Plex Mono, monospace">FORCE TRIANGLE</text>
          <text x={247} y={70} fill="#38bdf8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            Boom C = {res.valid ? `${res.jibCompressionN.toFixed(1)} N` : '--'}
          </text>
          <text x={247} y={90} fill="#f59e0b" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            Tie  T = {res.valid ? `${res.tieTensionN.toFixed(1)} N` : '--'}
          </text>
          <text x={247} y={114} fill={res.valid ? '#cbd5e1' : '#ef4444'} fontSize={9} fontFamily="IBM Plex Mono, monospace">
            {res.valid ? `Residual: ${res.equilibriumResidualN.toExponential(0)}N` : 'Invalid Triangle'}
          </text>
          <text x={215} y={168} textAnchor="middle" fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            C_jib / L_jib = T_tie / L_tie = W / H_post
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Jib Crane Space & Force Diagram</span>
          <span>θ_jib={res.jibAngleFromHorizDeg.toFixed(1)}°</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_robot_dh') {
    const fk = solveForwardKinematics(mechRobot.rows);
    // Compute planar XY reach (excluding vertical Z_0 quill dM!) and elevation envelope independently
    const maxXY = Math.max(
      0.25,
      mechRobot.rows.reduce((acc, r, i) => {
        const f = fk.frames[i];
        const radial = f ? Math.hypot(f.zAxis[0], f.zAxis[1]) : 0;
        const radialD = radial > 0.25 ? (r.jointType === 'P' ? Math.max(Math.abs(r.dM), Math.abs(r.maxVar ?? r.dM)) : Math.abs(r.dM)) : 0;
        return acc + Math.abs(r.aM) + radialD;
      }, 0),
    );
    const maxXZ = Math.max(0.35, maxXY, ...fk.frames.map((f) => Math.hypot(f.origin[0], f.origin[2])));
    const scaleElev = 62 / maxXZ;
    const scalePlan = 56 / maxXY;
    const xzOx = 110;
    const xzOy = 128;
    const xyOx = 320;
    const xyOy = 86;

    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Left: X-Z Side Elevation */}
          <line x1={32} y1={xzOy} x2={190} y2={xzOy} stroke="#334155" />
          <text x={110} y={20} textAnchor="middle" fill="#94a3b8" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">SIDE ELEVATION (X-Z)</text>
          {fk.frames.slice(0, -1).map((f0, i) => {
            const f1 = fk.frames[i + 1];
            return (
              <line
                key={i}
                x1={xzOx + f0.origin[0] * scaleElev}
                y1={xzOy - f0.origin[2] * scaleElev}
                x2={xzOx + f1.origin[0] * scaleElev}
                y2={xzOy - f1.origin[2] * scaleElev}
                stroke="#f97316"
                strokeWidth={3}
              />
            );
          })}
          {fk.frames.map((f, i) => (
            <circle key={i} cx={xzOx + f.origin[0] * scaleElev} cy={xzOy - f.origin[2] * scaleElev} r={3.5} fill={i === fk.frames.length - 1 ? '#22e56b' : '#38bdf8'} />
          ))}
          <circle cx={xzOx + mechRobot.ikTarget.x * scaleElev} cy={xzOy - mechRobot.ikTarget.z * scaleElev} r={4} fill="none" stroke="#3fe4ff" strokeDasharray="2 2" />

          {/* Right: X-Y Top Reach Plan */}
          <circle cx={xyOx} cy={xyOy} r={56} fill="none" stroke="#1e293b" strokeDasharray="3 3" />
          <text x={320} y={20} textAnchor="middle" fill="#94a3b8" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">TOP PLAN (X-Y · R={maxXY.toFixed(2)}m)</text>
          {fk.frames.slice(0, -1).map((f0, i) => {
            const f1 = fk.frames[i + 1];
            return (
              <line
                key={i}
                x1={xyOx + f0.origin[0] * scalePlan}
                y1={xyOy - f0.origin[1] * scalePlan}
                x2={xyOx + f1.origin[0] * scalePlan}
                y2={xyOy - f1.origin[1] * scalePlan}
                stroke="#f97316"
                strokeWidth={3}
              />
            );
          })}
          {fk.frames.map((f, i) => (
            <circle key={i} cx={xyOx + f.origin[0] * scalePlan} cy={xyOy - f.origin[1] * scalePlan} r={3.5} fill={i === fk.frames.length - 1 ? '#22e56b' : '#38bdf8'} />
          ))}
          <circle cx={xyOx + mechRobot.ikTarget.x * scalePlan} cy={xyOy - mechRobot.ikTarget.y * scalePlan} r={4} fill="none" stroke="#3fe4ff" strokeDasharray="2 2" />

          <text x={215} y={170} textAnchor="middle" fill={fk.withinLimits ? '#22e56b' : '#ef4444'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            EE = [{fk.endEffectorPos.map((v) => v.toFixed(3)).join(', ')}] m · {mechRobot.presetId}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>D-H Kinematic Orthographic Twin</span>
          <span>{mechRobot.rows.length}-DOF</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_code_vector') {
    const pv = evaluateVectorAlgorithmParity(mechCodeVector.forces, mechCodeVector);
    const cx = 115;
    const cy = 88;
    const clampedUserR = pv.codeOk ? Math.min(pv.userResultantN, Math.max(25, pv.engineResultantN * 2.5)) : 0;
    const maxV = Math.max(12, pv.engineResultantN, clampedUserR, ...mechCodeVector.forces.map((f) => f.magnitudeN));
    const scale = 56 / maxV;

    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          <circle cx={cx} cy={cy} r={58} fill="none" stroke="#1e293b" strokeDasharray="3 3" />
          <line x1={cx - 64} y1={cy} x2={cx + 64} y2={cy} stroke="#1e293b" />
          <line x1={cx} y1={cy - 64} x2={cx} y2={cy + 64} stroke="#1e293b" />
          <text x={cx + 66} y={cy + 3} fill="#475569" fontSize={7.5} fontFamily="IBM Plex Mono, monospace">+X</text>
          <text x={cx + 4} y={cy - 64} fill="#475569" fontSize={7.5} fontFamily="IBM Plex Mono, monospace">+Y</text>
          {mechCodeVector.forces.map((f, i) => {
            const rad = (f.angleDeg * Math.PI) / 180;
            const ex = cx + Math.cos(rad) * f.magnitudeN * scale;
            const ey = cy - Math.sin(rad) * f.magnitudeN * scale;
            const col = FORCE_PALETTE[i % FORCE_PALETTE.length];
            return (
              <g key={f.id}>
                <ArrowLine x1={cx} y1={cy} x2={ex} y2={ey} color={col} width={1.8} />
                <text x={ex + Math.cos(rad) * 8} y={ey - Math.sin(rad) * 8} textAnchor="middle" fill={col} fontSize={7.5} fontFamily="IBM Plex Mono, monospace">{f.label}</text>
              </g>
            );
          })}
          <ArrowLine x1={cx} y1={cy} x2={cx + pv.engineFxN * scale} y2={cy - pv.engineFyN * scale} color="#22e56b" width={2.8} />
          {pv.codeOk && (
            <ArrowLine
              x1={cx}
              y1={cy}
              x2={cx + clampedUserR * Math.cos((pv.userAngleDeg * Math.PI) / 180) * scale}
              y2={cy - clampedUserR * Math.sin((pv.userAngleDeg * Math.PI) / 180) * scale}
              color={pv.matched ? '#3fe4ff' : '#ef4444'}
              width={2}
              dashed
            />
          )}
          <rect x={222} y={24} width={192} height={116} rx={4} fill="#0a0f18" stroke="#1e293b" />
          <text x={234} y={44} fill="#94a3b8" fontSize={9} fontFamily="IBM Plex Mono, monospace">CODE VS ENGINE</text>
          <text x={234} y={66} fill="#22e56b" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">True R={pv.engineResultantN.toFixed(2)}N@{pv.engineAngleDeg.toFixed(1)}°</text>
          <text x={234} y={86} fill={pv.matched ? '#3fe4ff' : '#ef4444'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            {pv.codeOk ? `Code R=${pv.userResultantN.toFixed(2)}N@${pv.userAngleDeg.toFixed(1)}°` : 'Syntax Error'}
          </text>
          <text x={234} y={114} fill={pv.matched ? '#22e56b' : '#ef4444'} fontSize={9} fontFamily="IBM Plex Mono, monospace">
            {pv.matched ? 'EXACT PARITY' : 'MISMATCH'}
          </text>
          <text x={215} y={170} textAnchor="middle" fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            Green = @techne/engine · Dashed = User Formula
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Coplanar Vector Code Verifier</span>
          <span>{pv.matched ? 'PARITY OK' : 'BUG / EDIT'}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_beam' || spec.benchType === 'mech_code_beam') {
    const activeBeam: typeof mechBeam =
      spec.benchType === 'mech_code_beam'
        ? {
            lengthM: mechCodeBeam.lengthM,
            supportStyle: 'simply_supported',
            supportAXM: mechCodeBeam.supportAXM,
            supportBXM: mechCodeBeam.supportBXM,
            pointLoads: [
              { id: 'W1', magnitudeN: mechCodeBeam.w1N, xM: mechCodeBeam.x1M, angleDeg: -90 },
              { id: 'W2', magnitudeN: mechCodeBeam.w2N, xM: mechCodeBeam.x2M, angleDeg: -90 },
            ],
            udlEnabled: mechCodeBeam.udlNpm > 0,
            udlStartM: 0,
            udlEndM: mechCodeBeam.lengthM,
            udlStartNpm: mechCodeBeam.udlNpm,
            udlEndNpm: mechCodeBeam.udlNpm,
            appliedMomentNm: 0,
            appliedMomentXM: 0,
          }
        : mechBeam;
    const isCant = activeBeam.supportStyle === 'cantilever';
    const supports = isCant
      ? [{ id: 'W', kind: 'fixed' as const, xM: 0 }]
      : [
          { id: 'A', kind: 'hinge' as const, xM: activeBeam.supportAXM },
          { id: 'B', kind: 'roller' as const, xM: activeBeam.supportBXM },
        ];
    const loads: BeamLoadInput[] = activeBeam.pointLoads.map((p) => ({
      id: p.id,
      kind: 'point',
      magnitudeN: p.magnitudeN,
      xM: p.xM,
      angleDeg: p.angleDeg,
    }));
    if (activeBeam.udlEnabled) {
      loads.push({
        kind: 'distributed',
        startXM: activeBeam.udlStartM,
        endXM: activeBeam.udlEndM,
        startIntensityNpm: activeBeam.udlStartNpm,
        endIntensityNpm: activeBeam.udlEndNpm,
      });
    }
    if (Math.abs(activeBeam.appliedMomentNm) > 1e-6) {
      loads.push({ kind: 'moment', momentNm: activeBeam.appliedMomentNm, xM: activeBeam.appliedMomentXM });
    }
    const pb = spec.benchType === 'mech_code_beam' ? evaluateBeamAlgorithmParity(mechCodeBeam) : null;
    const sol = solveBeamReactions(activeBeam.lengthM, supports, loads, 45);
    const x0 = 42;
    const x1 = 392;
    const mapX = (xm: number) => x0 + (xm / Math.max(0.5, activeBeam.lengthM)) * (x1 - x0);
    const sfdBaseY = 98;
    const bmdBaseY = 140;
    const vMax = Math.max(10, sol.maxAbsShearN);
    const mMax = Math.max(10, sol.maxAbsMomentNm);
    const sfdPts = sol.diagram
      .map((p) => `${mapX(p.xM).toFixed(1)},${(sfdBaseY - (p.shearN / vMax) * 18).toFixed(1)}`)
      .join(' ');
    const bmdPts = sol.diagram
      .map((p) => `${mapX(p.xM).toFixed(1)},${(bmdBaseY - (p.momentNm / mMax) * 17).toFixed(1)}`)
      .join(' ');

    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Beam FBD Top Band */}
          {isCant && (
            <g>
              <rect x={x0 - 8} y={32} width={8} height={32} fill="#334155" stroke="#94a3b8" strokeWidth={1} />
              <path d={`M ${x0 - 14} 58 A 14 14 0 1 1 ${x0 - 14} 38`} fill="none" stroke="#f59e0b" strokeWidth={1.8} />
              <text x={x0 - 18} y={30} textAnchor="end" fill="#f59e0b" fontSize={7.5} fontFamily="IBM Plex Mono, monospace">M_w</text>
            </g>
          )}
          <line x1={x0} y1={48} x2={x1} y2={48} stroke="#cbd5e1" strokeWidth={3.5} />
          {activeBeam.udlEnabled && (
            <polygon
              points={`${mapX(activeBeam.udlStartM)},48 ${mapX(activeBeam.udlStartM)},${48 - Math.min(24, activeBeam.udlStartNpm * 0.25)} ${mapX(activeBeam.udlEndM)},${48 - Math.min(24, activeBeam.udlEndNpm * 0.25)} ${mapX(activeBeam.udlEndM)},48`}
              fill="rgba(249,115,22,0.28)"
              stroke="#f97316"
            />
          )}
          {activeBeam.pointLoads.map((p) =>
            p.magnitudeN > 1e-4 ? (
              <ArrowLine key={p.id} x1={mapX(p.xM)} y1={14} x2={mapX(p.xM)} y2={45} color="#f59e0b" width={2} />
            ) : null,
          )}
          {sol.supports.map((s, idx) => {
            const sx = mapX(s.xM);
            const up = s.ryN >= 0;
            return (
              <g key={s.id}>
                {!isCant && idx === 0 && (
                  <polygon points={`${sx},50 ${sx - 5},59 ${sx + 5},59`} fill="none" stroke="#94a3b8" strokeWidth={1.2} />
                )}
                {!isCant && idx === 1 && (
                  <circle cx={sx} cy={54} r={4.5} fill="none" stroke="#94a3b8" strokeWidth={1.2} />
                )}
                {Math.abs(s.ryN) > 0.1 && (
                  <ArrowLine x1={sx} y1={up ? 73 : 51} x2={sx} y2={up ? 51 : 73} color="#22e56b" width={2} />
                )}
              </g>
            );
          })}
          {pb && pb.codeOk && !pb.matched && (
            <>
              <ArrowLine
                x1={mapX(mechCodeBeam.supportAXM) + 4}
                y1={pb.userRaN >= 0 ? 73 : 51}
                x2={mapX(mechCodeBeam.supportAXM) + 4}
                y2={pb.userRaN >= 0 ? 51 : 73}
                color="#ef4444"
                width={1.8}
                dashed
              />
              <ArrowLine
                x1={mapX(mechCodeBeam.supportBXM) + 4}
                y1={pb.userRbN >= 0 ? 73 : 51}
                x2={mapX(mechCodeBeam.supportBXM) + 4}
                y2={pb.userRbN >= 0 ? 51 : 73}
                color="#ef4444"
                width={1.8}
                dashed
              />
            </>
          )}
          {pb && (
            <text x={392} y={20} textAnchor="end" fill={pb.matched ? '#22e56b' : '#ef4444'} fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
              {pb.matched ? 'CODE PARITY OK' : pb.codeOk ? `CODE RA=${pb.userRaN.toFixed(1)} RB=${pb.userRbN.toFixed(1)}` : 'SYNTAX ERROR'}
            </text>
          )}

          {/* Live SFD & BMD Bottom Bands */}
          <line x1={x0} y1={sfdBaseY} x2={x1} y2={sfdBaseY} stroke="#1e293b" />
          <text x={8} y={sfdBaseY + 3} fill="#38bdf8" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">V(x)</text>
          {sol.diagram.length > 1 && <polyline fill="none" stroke="#38bdf8" strokeWidth={1.8} points={sfdPts} />}

          <line x1={x0} y1={bmdBaseY} x2={x1} y2={bmdBaseY} stroke="#1e293b" />
          <text x={8} y={bmdBaseY + 3} fill="#a855f7" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">M(x)</text>
          {sol.diagram.length > 1 && <polyline fill="none" stroke="#a855f7" strokeWidth={1.8} points={bmdPts} />}

          <text x={215} y={174} textAnchor="middle" fill="#cbd5e1" fontSize={9} fontFamily="IBM Plex Mono, monospace">
            V_max={sol.maxAbsShearN.toFixed(1)}N · M_max={sol.maxAbsMomentNm.toFixed(2)}N·m {activeBeam.lengthM <= 1.25 ? '· (-50..0..+50cm)' : ''}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Beam FBD · SFD V(x) & BMD M(x)</span>
          <span>L = {activeBeam.lengthM} m</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'mech_friction') {
    const fr = solveInclinedFriction(mechFriction);
    const pivotX = 90;
    const pivotY = 152;
    const rampLen = 132;
    const rRad = (mechFriction.inclineDeg * Math.PI) / 180;
    const bx = pivotX + Math.cos(rRad) * 68 - Math.sin(rRad) * 14;
    const by = pivotY - Math.sin(rRad) * 68 - Math.cos(rRad) * 14;
    const px = pivotX + Math.cos(rRad) * rampLen;
    const py = pivotY - Math.sin(rRad) * rampLen;

    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          <line x1={38} y1={pivotY} x2={310} y2={pivotY} stroke="#334155" strokeWidth={2} />
          <g transform={`rotate(${-mechFriction.inclineDeg} ${pivotX} ${pivotY})`}>
            <line x1={pivotX} y1={pivotY} x2={pivotX + rampLen} y2={pivotY} stroke="#94a3b8" strokeWidth={4} />
            <rect x={pivotX + 52} y={pivotY - 26} width={34} height={24} fill="#1e293b" stroke="#38bdf8" strokeWidth={1.8} />
            {/* Normal N */}
            <ArrowLine x1={pivotX + 69} y1={pivotY - 26} x2={pivotX + 69} y2={pivotY - 58} color="#22e56b" width={2} />
            {/* Friction vector along ramp (suppressed when ~0 N) */}
            {Math.abs(fr.frictionForceUpSlopeN) > 1e-3 && (
              <ArrowLine
                x1={pivotX + 69}
                y1={pivotY - 12}
                x2={pivotX + (fr.frictionForceUpSlopeN >= 0 ? 105 : 33)}
                y2={pivotY - 12}
                color="#ef4444"
                width={2}
              />
            )}
            {/* Pan cord pull up-slope */}
            {mechFriction.panMassKg > 0 && (
              <ArrowLine x1={pivotX + 86} y1={pivotY - 14} x2={pivotX + 122} y2={pivotY - 14} color="#f59e0b" width={2} />
            )}
          </g>
          {/* Pulley + Vertical Pan + Vertical Gravity mg (kept inside 0..182 viewBox up to 60 deg & clear of ramp) */}
          <circle cx={px} cy={py - 4} r={5} fill="#d97706" />
          <line x1={px + 5} y1={py - 4} x2={px + 5} y2={Math.min(156, py + 26)} stroke="#e2e8f0" strokeWidth={1.5} />
          <ArrowLine x1={bx} y1={by} x2={bx} y2={Math.min(156, by + 30)} color="#a855f7" width={2} />
          <text x={bx - 8} y={Math.min(156, by + 26)} textAnchor="end" fill="#a855f7" fontSize={8} fontFamily="IBM Plex Mono, monospace">mg</text>
          <text x={315} y={36} fill="#94a3b8" fontSize={9} fontFamily="IBM Plex Mono, monospace">
            θ={mechFriction.inclineDeg.toFixed(1)}°
          </text>
          <text x={315} y={54} fill="#cbd5e1" fontSize={9} fontFamily="IBM Plex Mono, monospace">
            Repose={fr.angleOfReposeDeg.toFixed(1)}°
          </text>
          <text x={315} y={72} fill={fr.motionState === 'STATIC' ? '#22e56b' : '#f59e0b'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            {fr.motionState}
          </text>
          <text x={215} y={172} textAnchor="middle" fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            μₛ={fr.muStatic.toFixed(2)} · N={fr.normalForceN.toFixed(1)}N · a={fr.accelerationMps2.toFixed(2)}m/s²
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Inclined Plane Friction FBD</span>
          <span>{mechFriction.surfaceId}</span>
        </div>
      </div>
    );
  }

  // AMRD-09 Coefficient of Restitution Twin
  const dr = solveRestitutionDrop({
    materialId: mechRestitution.materialId,
    restitutionE: mechRestitution.restitutionE,
    dropHeightM: mechRestitution.dropHeightM,
    bounceCount: 4,
  });
  const col = solveDirectCollision({
    m1Kg: mechRestitution.m1Kg,
    u1Mps: mechRestitution.u1Mps,
    m2Kg: mechRestitution.m2Kg,
    u2Mps: mechRestitution.u2Mps,
    restitutionE: mechRestitution.restitutionE,
  });
  const heights = [mechRestitution.dropHeightM, ...dr.bounceHeightsM];
  const hMax = Math.max(1.0, mechRestitution.dropHeightM);

  return (
    <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
      <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
        {mechRestitution.mode === 'drop' ? (
          <>
            <line x1={44} y1={142} x2={386} y2={142} stroke="#475569" strokeWidth={2.5} />
            {heights.map((hk, k) => {
              const bx = 70 + k * 72;
              const topY = 142 - (hk / hMax) * 105;
              return (
                <g key={k}>
                  <line x1={bx} y1={142} x2={bx} y2={topY} stroke="#1e293b" strokeDasharray="3 2" />
                  <circle cx={bx} cy={topY} r={5} fill={k === 0 ? '#cbd5e1' : '#22e56b'} />
                  <text x={bx} y={Math.max(18, topY - 8)} textAnchor="middle" fill="#cbd5e1" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
                    h{k + 1}={hk.toFixed(2)}
                  </text>
                </g>
              );
            })}
            <text x={215} y={170} textAnchor="middle" fill="#22e56b" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
              h_k = h₁·e^(2k)  |  e = {dr.restitutionE.toFixed(2)}  |  Loss = {(dr.energyLossFraction * 100).toFixed(1)}%
            </text>
          </>
        ) : (
          <>
            <line x1={40} y1={84} x2={390} y2={84} stroke="#334155" strokeWidth={2} />
            <circle cx={145} cy={84} r={16} fill="#0f172a" stroke="#38bdf8" strokeWidth={2} />
            <text x={145} y={87} textAnchor="middle" fill="#38bdf8" fontSize={8} fontFamily="IBM Plex Mono, monospace">m₁</text>
            <ArrowLine x1={145} y1={56} x2={145 + Math.max(-42, Math.min(42, mechRestitution.u1Mps * 12))} y2={56} color="#38bdf8" width={2} />
            <text x={145} y={46} textAnchor="middle" fill="#38bdf8" fontSize={8} fontFamily="IBM Plex Mono, monospace">u₁</text>
            <ArrowLine x1={145} y1={112} x2={145 + Math.max(-42, Math.min(42, col.v1Mps * 12))} y2={112} color="#22e56b" width={2} />
            <text x={145} y={128} textAnchor="middle" fill="#22e56b" fontSize={8} fontFamily="IBM Plex Mono, monospace">v₁</text>

            <circle cx={275} cy={84} r={14} fill="#0f172a" stroke="#f59e0b" strokeWidth={2} />
            <text x={275} y={87} textAnchor="middle" fill="#f59e0b" fontSize={8} fontFamily="IBM Plex Mono, monospace">m₂</text>
            {Math.abs(mechRestitution.u2Mps) > 0.05 && (
              <ArrowLine x1={275} y1={56} x2={275 + Math.max(-42, Math.min(42, mechRestitution.u2Mps * 12))} y2={56} color="#f59e0b" width={2} />
            )}
            <text x={275} y={46} textAnchor="middle" fill="#f59e0b" fontSize={8} fontFamily="IBM Plex Mono, monospace">u₂</text>
            <ArrowLine x1={275} y1={112} x2={275 + Math.max(-42, Math.min(42, col.v2Mps * 12))} y2={112} color="#22e56b" width={2} />
            <text x={275} y={128} textAnchor="middle" fill="#22e56b" fontSize={8} fontFamily="IBM Plex Mono, monospace">v₂</text>
            <text x={215} y={168} textAnchor="middle" fill={col.valid ? '#cbd5e1' : '#f59e0b'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
              {col.valid ? `v₁=${col.v1Mps.toFixed(2)} m/s · v₂=${col.v2Mps.toFixed(2)} m/s · p=${col.momentumAfterKgMps.toFixed(2)} kg·m/s` : col.reason}
            </text>
          </>
        )}
      </svg>
      <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
        <span>{mechRestitution.mode === 'drop' ? 'Restitution Bounce Peak Decay' : '1D Central Impact Impulse'}</span>
        <span>e = {dr.restitutionE.toFixed(2)}</span>
      </div>
    </div>
  );
}
