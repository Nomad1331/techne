import { useMemo, useState } from 'react';
import {
  OPTICAL_MEDIA,
  computeWedgeThicknessUm,
  newtonsRingIntensityAtOffset,
  regressNewtonsRings,
  solveNewtonsRings,
  solveWedgeFilm,
  toVernierReading,
  validateVernierReading,
  wedgeIntensityAtX,
  type OpticalMediumId,
} from '@techne/engine';
import { useLab } from '../store/labStore.js';

interface RingEdgeLog {
  orderN: number;
  leftMm?: number;
  rightMm?: number;
}

export function OpticsMicroscopePanel() {
  const { experimentId, microscope, updateMicroscope, recordTrial } = useLab();
  const isNewton = microscope.mode === 'newton';

  const initReading = toVernierReading(microscope.carriageMm);
  const [msrInput, setMsrInput] = useState(initReading.msrMm.toFixed(0));
  const [vsrInput, setVsrInput] = useState(String(initReading.vsrDiv));
  const [selectedOrder, setSelectedOrder] = useState(2);
  const [targetEdge, setTargetEdge] = useState<'left' | 'right'>('left');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Store recorded readings per medium so Air vs Water shrinkage (1/sqrt(mu)) can be compared live
  const [ringEdgesByMedium, setRingEdgesByMedium] = useState<
    Record<OpticalMediumId, Record<number, RingEdgeLog>>
  >({ air: {}, water: {}, oil: {} });
  const [wedgeStopsByMedium, setWedgeStopsByMedium] = useState<
    Record<OpticalMediumId, Array<{ fringeIdx: number; posMm: number }>>
  >({ air: [], water: [], oil: [] });

  const wedgeRes = useMemo(
    () =>
      solveWedgeFilm({
        wavelengthNm: microscope.wavelengthNm,
        wireThicknessUm: microscope.wireThicknessUm,
        plateLengthMm: microscope.plateLengthMm,
        medium: microscope.medium,
      }),
    [
      microscope.wavelengthNm,
      microscope.wireThicknessUm,
      microscope.plateLengthMm,
      microscope.medium,
    ],
  );

  const ringsRes = useMemo(
    () =>
      solveNewtonsRings({
        wavelengthNm: microscope.wavelengthNm,
        lensRadiusMm: microscope.lensRadiusMm,
        medium: microscope.medium,
      }),
    [microscope.wavelengthNm, microscope.lensRadiusMm, microscope.medium],
  );

  const trueScale = useMemo(
    () => toVernierReading(microscope.carriageMm),
    [microscope.carriageMm],
  );

  const centerMm = 20.0;
  const viewHalfSpanMm = isNewton ? 3.2 : 1.6;
  const sliceCount = 72;

  const newtonCircles = useMemo(() => {
    if (!isNewton) return [];
    // Compute concentric radial ring slices out to 4.5 mm around lens contact center (20.0 mm)
    const ringCount = 90;
    const maxRmm = 4.5;
    const pxPerMm = 164 / (2 * viewHalfSpanMm);
    const stepMm = maxRmm / ringCount;
    const list: Array<{ rPx: number; strokeW: number; color: string }> = [];
    for (let i = ringCount; i >= 1; i--) {
      const rMm = (i - 0.5) * stepMm;
      const lit = Math.max(
        0.06,
        Math.min(
          1,
          newtonsRingIntensityAtOffset(
            rMm,
            microscope.wavelengthNm,
            microscope.lensRadiusMm,
            ringsRes.mu,
          ),
        ),
      );
      const rCol = Math.round(54 + lit * 201);
      const gCol = Math.round(28 + lit * 180);
      const bCol = Math.round(5 + lit * 27);
      list.push({
        rPx: rMm * pxPerMm,
        strokeW: stepMm * pxPerMm + 0.9,
        color: `rgb(${rCol}, ${gCol}, ${bCol})`,
      });
    }
    return list;
  }, [
    isNewton,
    microscope.wavelengthNm,
    microscope.lensRadiusMm,
    ringsRes.mu,
    viewHalfSpanMm,
  ]);

  const eyepieceSlices = useMemo(() => {
    if (isNewton) return [];
    const out: Array<{ xPx: number; wPx: number; color: string }> = [];
    const rPx = 82;
    const xStartPx = 90 - rPx;
    const widthPx = (2 * rPx) / sliceCount;

    for (let i = 0; i < sliceCount; i++) {
      const frac = (i + 0.5) / sliceCount;
      const worldX = microscope.carriageMm + (frac - 0.5) * 2 * viewHalfSpanMm;
      const intensity = wedgeIntensityAtX(worldX, wedgeRes.fringeWidthMm, 18.0);
      const lit = Math.max(0.06, Math.min(1, intensity));
      const r = Math.round(58 + lit * 197);
      const g = Math.round(32 + lit * 176);
      const b = Math.round(6 + lit * 26);
      out.push({
        xPx: xStartPx + i * widthPx,
        wPx: widthPx + 0.6,
        color: `rgb(${r}, ${g}, ${b})`,
      });
    }
    return out;
  }, [isNewton, microscope.carriageMm, wedgeRes.fringeWidthMm, viewHalfSpanMm]);

  const activeRingEdges = ringEdgesByMedium[microscope.medium];
  const completedRingObs = useMemo(() => {
    const list: Array<{ orderN: number; diameterMm: number; diameterSq: number }> = [];
    for (const [k, v] of Object.entries(activeRingEdges)) {
      if (v.leftMm !== undefined && v.rightMm !== undefined) {
        const d = Math.abs(v.rightMm - v.leftMm);
        list.push({
          orderN: Number(k),
          diameterMm: d,
          diameterSq: d * d,
        });
      }
    }
    return list.sort((a, b) => a.orderN - b.orderN);
  }, [activeRingEdges]);

  const airVsWaterRatio = useMemo(() => {
    const airR = ringEdgesByMedium.air[selectedOrder];
    const watR = ringEdgesByMedium.water[selectedOrder];
    if (
      airR?.leftMm !== undefined &&
      airR?.rightMm !== undefined &&
      watR?.leftMm !== undefined &&
      watR?.rightMm !== undefined
    ) {
      const dAir = Math.abs(airR.rightMm - airR.leftMm);
      const dWat = Math.abs(watR.rightMm - watR.leftMm);
      return dAir > 0 ? dWat / dAir : null;
    }
    return null;
  }, [ringEdgesByMedium, selectedOrder]);

  const newtonRegression = useMemo(
    () =>
      regressNewtonsRings({
        observations: completedRingObs.map((o) => ({ orderN: o.orderN, diameterMm: o.diameterMm })),
        wavelengthNm: microscope.wavelengthNm,
        mu: ringsRes.mu,
      }),
    [completedRingObs, microscope.wavelengthNm, ringsRes.mu],
  );

  const activeWedgeStops = wedgeStopsByMedium[microscope.medium];
  const recoveredWedge = useMemo(() => {
    if (activeWedgeStops.length < 2) return null;
    const first = activeWedgeStops[0];
    const last = activeWedgeStops[activeWedgeStops.length - 1];
    const deltaCount = Math.abs(last.fringeIdx - first.fringeIdx);
    if (deltaCount === 0) return null;
    const betaEst = Math.abs(last.posMm - first.posMm) / deltaCount;
    const wireEstUm = computeWedgeThicknessUm({
      fringeWidthMm: betaEst,
      wavelengthNm: microscope.wavelengthNm,
      plateLengthMm: microscope.plateLengthMm,
      mu: wedgeRes.mu,
    });
    return { betaEst, wireEstUm };
  }, [activeWedgeStops, microscope.wavelengthNm, microscope.plateLengthMm, wedgeRes.mu]);

  const handleVerifyAndRecord = () => {
    if (!msrInput.trim() || !vsrInput.trim()) {
      setFeedback({
        ok: false,
        msg: 'Enter both MSR (whole mm) and VSR division (0..49) before verifying.',
      });
      return;
    }
    const studentMsr = Number(msrInput);
    const studentVsr = Number(vsrInput);
    const check = validateVernierReading({
      truePosMm: microscope.carriageMm,
      studentMsrMm: studentMsr,
      studentVsrDiv: studentVsr,
    });

    if (!check.matched) {
      setFeedback({
        ok: false,
        msg: `Misread rejected: you entered ${check.studentPosMm.toFixed(2)} mm (diff ${check.errorMm.toFixed(2)} mm). Check MSR (1.0 mm) & coinciding VSR tick (x0.02 mm).`,
      });
      return;
    }

    if (isNewton) {
      const updatedMediumMap = {
        ...ringEdgesByMedium[microscope.medium],
        [selectedOrder]: {
          ...(ringEdgesByMedium[microscope.medium][selectedOrder] ?? {}),
          orderN: selectedOrder,
          [targetEdge === 'left' ? 'leftMm' : 'rightMm']: check.trueReading.posMm,
        },
      };
      setRingEdgesByMedium((prev) => ({
        ...prev,
        [microscope.medium]: updatedMediumMap,
      }));
      const pair = updatedMediumMap[selectedOrder];
      if (pair.leftMm !== undefined && pair.rightMm !== undefined) {
        const d = Math.abs(pair.rightMm - pair.leftMm);
        recordTrial({
          psuCh1V: selectedOrder,
          dmmValue: Number((d * d).toFixed(3)),
          dmmUnit: 'mm²',
          wavelengthLabel: `${microscope.medium} n=${selectedOrder} (D=${d.toFixed(2)}mm)`,
        });
        setFeedback({
          ok: true,
          msg: `Ring n=${selectedOrder} complete (${microscope.medium}): D = ${d.toFixed(2)} mm, D² = ${(d * d).toFixed(2)} mm²`,
        });
      } else {
        setFeedback({
          ok: true,
          msg: `Logged ${targetEdge} edge for ring n=${selectedOrder} at ${check.trueReading.posMm.toFixed(2)} mm. Now align ${targetEdge === 'left' ? 'right' : 'left'} edge.`,
        });
        setTargetEdge((prev) => (prev === 'left' ? 'right' : 'left'));
      }
    } else {
      const lastStop = activeWedgeStops[activeWedgeStops.length - 1];
      if (lastStop && Math.abs(check.trueReading.posMm - lastStop.posMm) < 0.04) {
        setFeedback({
          ok: false,
          msg: `Carriage did not advance from #${lastStop.fringeIdx + 1} (${lastStop.posMm.toFixed(2)} mm). Translate to the NEXT dark fringe first.`,
        });
        return;
      }
      const idx = activeWedgeStops.length;
      const nextStops = [...activeWedgeStops, { fringeIdx: idx, posMm: check.trueReading.posMm }];
      setWedgeStopsByMedium((prev) => ({
        ...prev,
        [microscope.medium]: nextStops,
      }));
      recordTrial({
        psuCh1V: idx + 1,
        dmmValue: check.trueReading.posMm,
        dmmUnit: 'mm',
        wavelengthLabel: `${microscope.medium} fringe #${idx + 1}`,
      });
      setFeedback({
        ok: true,
        msg: `Verified fringe #${idx + 1} at ${check.trueReading.posMm.toFixed(2)} mm (${microscope.medium}).`,
      });
    }
  };

  // Zoomed Vernier SVG tick geometry: 1 MSD = 1.0 mm, 50 Vernier divisions = 49 mm (LC = 0.02 mm)
  const msrWindowStart = Math.max(0, trueScale.msrMm - 3);
  const pxPerMm = 6.8;
  const mainOriginPx = 16;
  const zeroPx = mainOriginPx + (trueScale.posMm - msrWindowStart) * pxPerMm;

  return (
    <div
      style={{
        border: '1px solid rgba(250, 204, 21, 0.35)',
        borderRadius: 5,
        background: '#0d131a',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      data-testid="panel-optics-microscope"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: '#facc15' }}>
          {experimentId} · SODIUM 5893 Å MICROSCOPE ({isNewton ? "NEWTON'S RINGS" : 'WEDGE FILM'})
        </span>
        <span className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }}>
          μ = {OPTICAL_MEDIA[microscope.medium].mu.toFixed(3)}
        </span>
      </div>

      {/* Liquid Drop Pipette Selector */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>Pipette Liquid:</span>
        {(['air', 'water', 'oil'] as OpticalMediumId[]).map((mId) => {
          const m = OPTICAL_MEDIA[mId];
          const active = microscope.medium === mId;
          return (
            <button
              key={mId}
              type="button"
              className="btn mono"
              data-testid={`medium-${mId}`}
              style={{
                padding: '3px 8px',
                fontSize: 10.5,
                borderColor: active ? '#38bdf8' : 'var(--rule)',
                background: active ? 'rgba(56,189,248,0.16)' : 'var(--bg-elevated)',
              }}
              onClick={() => updateMicroscope({ medium: mId })}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Circular Sodium Eyepiece + Micrometer Controls */}
      <div style={{ display: 'grid', gridTemplateColumns: '184px 1fr', gap: 10, alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <svg
            width={180}
            height={180}
            viewBox="0 0 180 180"
            data-testid="eyepiece-svg"
            style={{ background: '#05070a', borderRadius: '50%', border: '2px solid #475569' }}
          >
            <defs>
              <clipPath id="eyepiece-clip">
                <circle cx={90} cy={90} r={82} />
              </clipPath>
            </defs>
            <g clipPath="url(#eyepiece-clip)">
              <rect x={0} y={0} width={180} height={180} fill="#1f1103" />
              {isNewton
                ? newtonCircles.map((c, idx) => (
                    <circle
                      key={idx}
                      cx={90 + ((centerMm - microscope.carriageMm) / (2 * viewHalfSpanMm)) * 164}
                      cy={90}
                      r={c.rPx}
                      fill="none"
                      stroke={c.color}
                      strokeWidth={c.strokeW}
                    />
                  ))
                : eyepieceSlices.map((s, idx) => (
                    <rect key={idx} x={s.xPx} y={6} width={s.wPx} height={168} fill={s.color} />
                  ))}
              {isNewton && (
                <circle
                  cx={90 + ((centerMm - microscope.carriageMm) / (2 * viewHalfSpanMm)) * 164}
                  cy={90}
                  r={4.5}
                  fill="rgba(25, 14, 2, 0.92)"
                />
              )}
            </g>
            {/* Fixed Ramsden Crosshairs */}
            <line x1={90} y1={8} x2={90} y2={172} stroke="rgba(15,23,42,0.88)" strokeWidth={1.3} />
            <line x1={8} y1={90} x2={172} y2={90} stroke="rgba(15,23,42,0.88)" strokeWidth={1.3} />
            <circle cx={90} cy={90} r={82} fill="none" stroke="#eab308" strokeWidth={1.5} opacity={0.45} />
          </svg>
          <span className="mono" style={{ fontSize: 10, color: '#fde047' }}>
            Eyepiece Field · Crosshair at {microscope.carriageMm.toFixed(2)} mm
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span>Micrometer Carriage ({microscope.carriageMm.toFixed(2)} mm)</span>
            <input
              type="range"
              min={isNewton ? 15.0 : 18.0}
              max={isNewton ? 25.0 : 23.0}
              step={0.02}
              data-testid="microscope-carriage-slider"
              value={microscope.carriageMm}
              onChange={(e) => updateMicroscope({ carriageMm: Number(e.target.value) })}
            />
          </label>

          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {[-0.1, -0.02, 0.02, 0.1].map((delta) => (
              <button
                key={delta}
                type="button"
                className="btn mono"
                data-testid={`carriage-nudge-${delta}`}
                style={{ padding: '2px 6px', fontSize: 10 }}
                onClick={() =>
                  updateMicroscope({
                    carriageMm: Number(
                      Math.max(isNewton ? 15 : 18, Math.min(isNewton ? 25 : 23, microscope.carriageMm + delta)).toFixed(2),
                    ),
                  })
                }
              >
                {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)} mm
              </button>
            ))}
          </div>

          {isNewton ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <label className="mono" style={{ fontSize: 10.5, color: 'var(--ink-dim)' }}>
                Ring n:{' '}
                <select
                  value={selectedOrder}
                  data-testid="ring-order-select"
                  onChange={(e) => setSelectedOrder(Number(e.target.value))}
                  style={{ background: '#070a0f', color: 'var(--ink)', border: '1px solid var(--rule)', padding: '2px 4px', borderRadius: 3 }}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>n = {n}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn mono"
                data-testid="ring-edge-left"
                style={{ padding: '2px 7px', fontSize: 10, borderColor: targetEdge === 'left' ? '#3fe4ff' : 'var(--rule)' }}
                onClick={() => setTargetEdge('left')}
              >
                Left Edge
              </button>
              <button
                type="button"
                className="btn mono"
                data-testid="ring-edge-right"
                style={{ padding: '2px 7px', fontSize: 10, borderColor: targetEdge === 'right' ? '#3fe4ff' : 'var(--rule)' }}
                onClick={() => setTargetEdge('right')}
              >
                Right Edge
              </button>
            </div>
          ) : (
            <div className="mono" style={{ fontSize: 10.5, color: '#94a3b8' }}>
              Theory fringe β = {wedgeRes.fringeWidthMm.toFixed(4)} mm · Wire = {microscope.wireThicknessUm.toFixed(1)} µm
            </div>
          )}
        </div>
      </div>

      {/* Zoomed Main Scale & 50-div Vernier Scale Readout SVG (1 MSD = 1.0 mm, LC = 0.02 mm) */}
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#070a0f', padding: 6 }}>
        <div className="mono" style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
          <span>VERNIER SCALE (1 MSD = 1.0 mm · 50 div · LC = 0.02 mm)</span>
          <span style={{ color: '#3fe4ff' }}>MSR={trueScale.msrMm.toFixed(0)}mm | VSR Div={trueScale.vsrDiv}</span>
        </div>
        <svg width="100%" height="68" viewBox="0 0 420 68" data-testid="vernier-scale-svg">
          <rect x={0} y={0} width={420} height={68} fill="#05080c" />
          <line x1={8} y1={32} x2={412} y2={32} stroke="rgba(148,163,184,0.45)" strokeWidth={1} />
          {/* Main Scale 1.0 mm Ticks */}
          {Array.from({ length: 58 }).map((_, idx) => {
            const mmVal = msrWindowStart + idx;
            const x = mainOriginPx + idx * pxPerMm;
            const isMajor10 = mmVal % 10 === 0;
            const isHalf5 = mmVal % 5 === 0;
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={32}
                  x2={x}
                  y2={isMajor10 ? 12 : isHalf5 ? 18 : 23}
                  stroke={isMajor10 ? '#f8fafc' : '#94a3b8'}
                  strokeWidth={isMajor10 ? 1.4 : 0.9}
                />
                {isMajor10 && (
                  <text x={x} y={10} textAnchor="middle" fill="#cbd5e1" fontSize={7.5} fontFamily="IBM Plex Mono, monospace">
                    {(mmVal / 10).toFixed(0)}cm
                  </text>
                )}
              </g>
            );
          })}
          {/* Actual 50-division Vernier Caliper Scale (49 mm total width = 0..10 labeled every 5 div) */}
          {Array.from({ length: 51 }).map((_, div) => {
            const vx = zeroPx + div * 0.98 * pxPerMm;
            const isLabeled = div % 5 === 0;
            const isCoinciding = div === trueScale.vsrDiv;
            return (
              <g key={`v-${div}`}>
                <line
                  x1={vx}
                  y1={33}
                  x2={vx}
                  y2={isCoinciding ? 54 : isLabeled ? 50 : 44}
                  stroke={isCoinciding ? '#3fe4ff' : div === 0 ? '#22e56b' : '#eab308'}
                  strokeWidth={isCoinciding || div === 0 ? 1.6 : 0.85}
                />
                {isLabeled && (
                  <text
                    x={vx}
                    y={63}
                    textAnchor="middle"
                    fill={div === 0 ? '#22e56b' : '#fde047'}
                    fontSize={7.2}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {div / 5}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Student Self-Read Validation Bar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 6 }}>
          <label className="mono" style={{ fontSize: 10.5, display: 'flex', alignItems: 'center', gap: 4 }}>
            MSR (mm):
            <input
              type="number"
              step={1}
              value={msrInput}
              data-testid="vernier-msr-input"
              onChange={(e) => setMsrInput(e.target.value)}
              style={{ width: 66, background: '#0b1016', color: 'var(--ink)', border: '1px solid var(--rule)', padding: '2px 5px', borderRadius: 3 }}
            />
          </label>
          <label className="mono" style={{ fontSize: 10.5, display: 'flex', alignItems: 'center', gap: 4 }}>
            VSR (0..49):
            <input
              type="number"
              min={0}
              max={49}
              step={1}
              value={vsrInput}
              data-testid="vernier-vsr-input"
              onChange={(e) => setVsrInput(e.target.value)}
              style={{ width: 54, background: '#0b1016', color: 'var(--ink)', border: '1px solid var(--rule)', padding: '2px 5px', borderRadius: 3 }}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary mono"
            data-testid="verify-vernier-btn"
            style={{ padding: '3px 9px', fontSize: 10.5 }}
            onClick={handleVerifyAndRecord}
          >
            Verify & Record Trial
          </button>
        </div>

        {feedback && (
          <div
            className="mono"
            data-testid={feedback.ok ? 'vernier-ok' : 'vernier-error'}
            style={{
              marginTop: 5,
              padding: '4px 7px',
              borderRadius: 3,
              fontSize: 10.5,
              border: `1px solid ${feedback.ok ? 'rgba(34,229,107,0.5)' : 'rgba(255,56,92,0.55)'}`,
              background: feedback.ok ? 'rgba(34,229,107,0.1)' : 'rgba(255,56,92,0.12)',
              color: feedback.ok ? '#86efac' : '#fca5a5',
            }}
          >
            {feedback.msg}
          </div>
        )}
      </div>

      {/* Derived Physics Regression Summary */}
      {isNewton ? (
        <div className="mono" style={{ fontSize: 10.5, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 3 }} data-testid="newton-summary">
          <div>
            Ring Pairs ({microscope.medium}): {completedRingObs.length} completed · Theory ring n={selectedOrder}: D ={' '}
            {(ringsRes.rings.find((r) => r.orderN === selectedOrder)?.diameterMm ?? 0).toFixed(3)} mm
          </div>
          {completedRingObs.length >= 2 && (
            <div style={{ color: '#22e56b' }}>
              Regression R = {newtonRegression.radiusCurvatureMm.toFixed(2)} mm (True {microscope.lensRadiusMm} mm, R² = {newtonRegression.rSquared.toFixed(4)})
            </div>
          )}
          {airVsWaterRatio !== null && (
            <div style={{ color: '#38bdf8' }} data-testid="air-water-shrinkage-ratio">
              Water/Air Diameter Shrinkage Ratio D_water / D_air = {airVsWaterRatio.toFixed(4)} (Theory 1/√1.333 = {(1 / Math.sqrt(1.333)).toFixed(4)})
            </div>
          )}
        </div>
      ) : (
        <div className="mono" style={{ fontSize: 10.5, color: '#cbd5e1' }} data-testid="wedge-summary">
          Fringes Logged ({microscope.medium}): {activeWedgeStops.length}
          {recoveredWedge && (
            <span style={{ color: '#22e56b', marginLeft: 8 }}>
              β_avg = {recoveredWedge.betaEst.toFixed(4)} mm · Wire t = {recoveredWedge.wireEstUm.toFixed(2)} µm
            </span>
          )}
        </div>
      )}
    </div>
  );
}
