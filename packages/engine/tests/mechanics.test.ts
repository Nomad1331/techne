import { describe, expect, it } from 'vitest';
import {
  FRICTION_SURFACE_PRESETS,
  RESTITUTION_PRESETS,
  ROBOT_DH_PRESETS,
  evaluateBeamAlgorithmParity,
  evaluateMathExpression,
  evaluateVectorAlgorithmParity,
  inferRestitutionFromHeights,
  solve2RPlanarIK,
  solveBeamReactions,
  solveBellCrankLever,
  solveCoplanarSystem,
  solveDirectCollision,
  solveForwardKinematics,
  solveInclinedFriction,
  solveInverseKinematics,
  solveJibCrane,
  solveLamiTheorem,
  solveRestitutionDrop,
} from '../src/index.js';

describe('Brick 16 Mechanics Statics, Dynamics & Kinematics Kernel (AMRD-01..12)', () => {
  it('solves AMRD-01/02/03/11 concurrent & non-concurrent coplanar force systems + polygon + Varignon intercepts', () => {
    // Closed concurrent 3-4-5 triangle on Force Table
    const closed = solveCoplanarSystem([
      { magnitudeN: 3, angleDeg: 0 },
      { magnitudeN: 4, angleDeg: 90 },
      { magnitudeN: 5, angleDeg: 180 + Math.atan2(4, 3) * (180 / Math.PI) },
    ]);
    expect(closed.valid).toBe(true);
    expect(closed.inEquilibrium).toBe(true);
    expect(closed.centerPinContact).toBe(false);
    expect(closed.closureGapN).toBeLessThan(1e-9);
    const lastV = closed.polygonVertices[closed.polygonVertices.length - 1];
    expect(Math.hypot(lastV.xN, lastV.yN)).toBeLessThan(1e-9);

    // Non-concurrent Varignon check (AMRD-03 / AMRD-11):
    // F1 = 10 N @ 0 deg acting at (0, 2); F2 = 10 N @ 90 deg acting at (3, 0)
    // => Rx = 10, Ry = 10, R = 10*sqrt(2) @ 45 deg; M_O = (0*0 - 2*10) + (3*10 - 0*0) = +10 N*m
    const nonConc = solveCoplanarSystem([
      { magnitudeN: 10, angleDeg: 0, xM: 0, yM: 2 },
      { magnitudeN: 10, angleDeg: 90, xM: 3, yM: 0 },
    ]);
    expect(nonConc.valid).toBe(true);
    expect(nonConc.resultantN).toBeCloseTo(10 * Math.SQRT2, 6);
    expect(nonConc.resultantAngleDeg).toBeCloseTo(45, 6);
    expect(nonConc.quadrant).toBe('I');
    expect(nonConc.sumMomentOriginNm).toBeCloseTo(10, 6);
    expect(nonConc.perpendicularDistM).toBeCloseTo(10 / (10 * Math.SQRT2), 6);
    expect(nonConc.xInterceptM).toBeCloseTo(1.0, 6);
    expect(nonConc.yInterceptM).toBeCloseTo(-1.0, 6);
    expect(nonConc.inEquilibrium).toBe(false);
    expect(nonConc.centerPinContact).toBe(true);

    // KNOWN-BAD-RED 1: Empty force list must NEVER return vacuous equilibrium
    const empty = solveCoplanarSystem([]);
    expect(empty.valid).toBe(false);
    expect(empty.inEquilibrium).toBe(false);

    // KNOWN-BAD-RED 2: Pure couple (R = 0, M != 0) is NOT in equilibrium
    const pureCouple = solveCoplanarSystem([
      { magnitudeN: 15, angleDeg: 0, xM: 0, yM: 1 },
      { magnitudeN: 15, angleDeg: 180, xM: 0, yM: -1 },
    ]);
    expect(pureCouple.resultantN).toBeLessThan(1e-9);
    expect(Math.abs(pureCouple.sumMomentOriginNm)).toBeCloseTo(30, 6);
    expect(pureCouple.inEquilibrium).toBe(false);
  });

  it('verifies AMRD-04 Lami theorem ratios and rejects KNOWN-BAD-RED half-plane & collinear layouts', () => {
    const balanced = solveLamiTheorem({
      forces: [
        { magnitudeN: 10, angleDeg: 0 },
        { magnitudeN: 10, angleDeg: 120 },
        { magnitudeN: 10, angleDeg: 240 },
      ],
    });
    expect(balanced.valid).toBe(true);
    expect(balanced.canEquilibrateFromAngles).toBe(true);
    expect(balanced.isBalanced).toBe(true);
    expect(balanced.oppositeAnglesDeg).toEqual([120, 120, 120]);
    expect(balanced.lamiRatiosN[0]).toBeCloseTo(10 / Math.sin((120 * Math.PI) / 180), 5);
    expect(balanced.maxRelativeDeviation).toBeLessThan(1e-6);

    // KNOWN-BAD-RED: All 3 vectors lie in the top half-plane (0, 60, 120 deg -> gap 240 >= 180)
    const halfPlane = solveLamiTheorem({
      forces: [
        { magnitudeN: 10, angleDeg: 0 },
        { magnitudeN: 10, angleDeg: 60 },
        { magnitudeN: 10, angleDeg: 120 },
      ],
    });
    expect(halfPlane.canEquilibrateFromAngles).toBe(false);
    expect(halfPlane.isBalanced).toBe(false);
    expect(halfPlane.oppositeAnglesDeg).toEqual([60, 240, 60]);
    expect(halfPlane.oppositeAnglesDeg.reduce((a, b) => a + b, 0)).toBeCloseTo(360, 6);
    expect(halfPlane.lamiRatiosN).toEqual([0, 0, 0]);

    // KNOWN-BAD-RED: Collinear forces violate Lami preconditions
    const collinear = solveLamiTheorem({
      forces: [
        { magnitudeN: 10, angleDeg: 30 },
        { magnitudeN: 10, angleDeg: 30 },
        { magnitudeN: 20, angleDeg: 210 },
      ],
    });
    expect(collinear.valid).toBe(false);
  });

  it('evaluates AMRD-05 Bell Crank Lever moments & fulcrum reaction and detects imbalance tilt', () => {
    // Load moment: 20*0.15 + 10*0.25 = 5.5 N*m; springArm = 0.20 m => req spring = 27.5 N
    const bal = solveBellCrankLever({
      loads: [
        { weightN: 20, distanceM: 0.15 },
        { weightN: 10, distanceM: 0.25 },
      ],
      springArmLengthM: 0.2,
      springTensionN: 27.5,
    });
    expect(bal.valid).toBe(true);
    expect(bal.isBalanced).toBe(true);
    expect(bal.tiltDeg).toBe(0);
    expect(bal.requiredSpringTensionN).toBeCloseTo(27.5, 6);
    expect(bal.fulcrumRxN).toBeCloseTo(27.5, 6);
    expect(bal.fulcrumRyN).toBeCloseTo(30, 6);

    // KNOWN-BAD-RED: Under-tensioned spring causes heavy downward tilt (tiltDeg < 0)
    const sag = solveBellCrankLever({
      loads: [{ weightN: 20, distanceM: 0.2 }],
      springArmLengthM: 0.2,
      springTensionN: 12,
    });
    expect(sag.isBalanced).toBe(false);
    expect(sag.tiltDeg).toBeLessThan(0);

    // Non-90 deg bell crank (60 deg between arms => effective spring arm L2*sin(60))
    const angledCrank = solveBellCrankLever({
      loads: [{ weightN: 10, distanceM: 0.3 }],
      springArmLengthM: 0.2,
      springTensionN: 3 / (0.2 * Math.sin((60 * Math.PI) / 180)),
      leverAngleDeg: 60,
    });
    expect(angledCrank.valid).toBe(true);
    expect(angledCrank.isBalanced).toBe(true);
  });

  it('solves AMRD-06 Jib Crane compression & tie tension via equilibrium matrix + triangle check', () => {
    const jib = solveJibCrane({
      loadN: 50,
      postHeightM: 1.0,
      jibLengthM: 1.5,
      tieLengthM: 1.2,
    });
    expect(jib.valid).toBe(true);
    // Triangle of forces similarity against vertical post H=1.0: C_jib = 50*1.5/1 = 75, T_tie = 50*1.2/1 = 60
    expect(jib.jibCompressionN).toBeCloseTo(75, 6);
    expect(jib.jibSignedForceN).toBeCloseTo(-75, 6);
    expect(jib.tieTensionN).toBeCloseTo(60, 6);
    expect(jib.tieSignedForceN).toBeCloseTo(60, 6);
    expect(jib.equilibriumResidualN).toBeLessThan(1e-10);

    // Depressed jib angle below horizontal (apexYM < 0) still satisfies joint equilibrium
    const depressed = solveJibCrane({
      loadN: 40,
      postHeightM: 1.0,
      jibLengthM: 1.2,
      tieLengthM: 2.0,
    });
    expect(depressed.valid).toBe(true);
    expect(depressed.apexYM).toBeLessThan(0);
    expect(depressed.jibAngleFromHorizDeg).toBeLessThan(0);
    expect(depressed.equilibriumResidualN).toBeLessThan(1e-10);

    // KNOWN-BAD-RED: Triangle inequality violated
    const badCrane = solveJibCrane({
      loadN: 50,
      postHeightM: 1.0,
      jibLengthM: 1.0,
      tieLengthM: 2.5,
    });
    expect(badCrane.valid).toBe(false);
  });

  it('solves AMRD-07 & AMRD-12 beam support reactions (Point, Couple, UDL, UVL, Trapezoidal, Cantilever, Overhang) + SFD/BMD', () => {
    // 1. Simply supported 6m beam with UDL 100 N/m across [0, 6] => RA = RB = 300 N, M_max = wL^2/8 = 450 N*m
    const udl = solveBeamReactions(
      6,
      [
        { id: 'A', kind: 'hinge', xM: 0 },
        { id: 'B', kind: 'roller', xM: 6 },
      ],
      [{ kind: 'distributed', startXM: 0, endXM: 6, startIntensityNpm: 100, endIntensityNpm: 100 }],
    );
    expect(udl.valid).toBe(true);
    expect(udl.supports[0].ryN).toBeCloseTo(300, 6);
    expect(udl.supports[1].ryN).toBeCloseTo(300, 6);
    expect(udl.maxAbsMomentNm).toBeCloseTo(450, 4);
    expect(Math.abs(udl.residualFyN)).toBeLessThan(1e-9);
    expect(Math.abs(udl.residualMomentNm)).toBeLessThan(1e-9);

    // 2. Simply supported [0, 6] under ascending UVL 0 -> w=600 N/m: W = 1800 N, centroid = 4 m
    //    => RB = 1800 * (4/6) = 1200 N, RA = 600 N; zero shear at x = L/sqrt(3) => M_max = wL^2 / (9*sqrt(3))
    const uvl = solveBeamReactions(
      6,
      [
        { kind: 'hinge', xM: 0 },
        { kind: 'roller', xM: 6 },
      ],
      [{ kind: 'distributed', startXM: 0, endXM: 6, startIntensityNpm: 0, endIntensityNpm: 600 }],
    );
    expect(uvl.valid).toBe(true);
    expect(uvl.supports[0].ryN).toBeCloseTo(600, 6);
    expect(uvl.supports[1].ryN).toBeCloseTo(1200, 6);
    const sqrt3 = Math.sqrt(3);
    const analyticalUvlMmax = (600 * 36) / (9 * sqrt3);
    expect(uvl.maxAbsMomentNm).toBeCloseTo(analyticalUvlMmax, 3);

    // 3. Cantilever fixed at x = 0 with angled point load at free tip x = 4
    const cant = solveBeamReactions(
      4,
      [{ kind: 'fixed', xM: 0 }],
      [{ kind: 'point', magnitudeN: 100, xM: 4, angleDeg: -60 }],
    );
    expect(cant.valid).toBe(true);
    expect(cant.supports[0].rxN).toBeCloseTo(-50, 6);
    expect(cant.supports[0].ryN).toBeCloseTo(50 * sqrt3, 6);
    expect(cant.supports[0].momentNm).toBeCloseTo(200 * sqrt3, 5);

    // 4. Right-fixed cantilever (fixed at x = 4) with downward 100 N at x = 0 & overhanging beam + CCW couple jump
    const rightCant = solveBeamReactions(
      4,
      [{ kind: 'fixed', xM: 4 }],
      [{ kind: 'point', magnitudeN: 100, xM: 0 }],
    );
    expect(rightCant.valid).toBe(true);
    expect(rightCant.supports[0].ryN).toBeCloseTo(100, 6);
    expect(rightCant.supports[0].momentNm).toBeCloseTo(-400, 5);

    const overhangCouple = solveBeamReactions(
      6,
      [
        { kind: 'hinge', xM: 1 },
        { kind: 'roller', xM: 5 },
      ],
      [
        { kind: 'moment', momentNm: 120, xM: 3 },
        { kind: 'distributed', startXM: 0, endXM: 6, startIntensityNpm: 50, endIntensityNpm: 100 },
      ],
    );
    expect(overhangCouple.valid).toBe(true);
    expect(Math.abs(overhangCouple.residualFyN)).toBeLessThan(1e-9);
    expect(Math.abs(overhangCouple.residualMomentNm)).toBeLessThan(1e-9);
    // Across +120 CCW couple at x=3, internal moment M(x) steps down by 120
    const mBefore = overhangCouple.diagram.find((p) => p.xM < 3 && p.xM > 2.99);
    const mAfter = overhangCouple.diagram.find((p) => p.xM > 3 && p.xM < 3.01);
    expect(mBefore && mAfter ? mBefore.momentNm - mAfter.momentNm : 0).toBeCloseTo(120, 1);

    // KNOWN-BAD-RED: Dual roller supports with horizontal angled force lack horizontal restraint
    const unrestrainedRollers = solveBeamReactions(
      4,
      [
        { kind: 'roller', xM: 0 },
        { kind: 'roller', xM: 4 },
      ],
      [{ kind: 'point', magnitudeN: 50, xM: 2, angleDeg: -45 }],
    );
    expect(unrestrainedRollers.valid).toBe(false);

    // KNOWN-BAD-RED: 3 vertical supports are statically indeterminate
    const overConstrained = solveBeamReactions(
      6,
      [
        { kind: 'hinge', xM: 0 },
        { kind: 'roller', xM: 3 },
        { kind: 'roller', xM: 6 },
      ],
      [{ kind: 'point', magnitudeN: 100, xM: 1.5 }],
    );
    expect(overConstrained.valid).toBe(false);
  });

  it('captures AMRD-08 dry friction slip thresholds, up-slope pulley motion, and AMRD-09 restitution conservation', () => {
    // Steel on wood: mu_s = 0.45 => angle of repose = atan(0.45) = 24.2277 deg
    const reposeDeg = Math.atan(FRICTION_SURFACE_PRESETS.steel_wood.muStatic) * (180 / Math.PI);
    const staticHold = solveInclinedFriction({
      surfaceId: 'steel_wood',
      inclineDeg: reposeDeg - 0.5,
      blockMassKg: 2.0,
    });
    expect(staticHold.valid).toBe(true);
    expect(staticHold.motionState).toBe('STATIC');
    expect(staticHold.accelerationMps2).toBe(0);

    const slidingDown = solveInclinedFriction({
      surfaceId: 'steel_wood',
      inclineDeg: reposeDeg + 1.0,
      blockMassKg: 2.0,
    });
    expect(slidingDown.motionState).toBe('SLIPPING_DOWN');
    expect(slidingDown.accelerationMps2).toBeLessThan(0);

    const slidingUp = solveInclinedFriction({
      surfaceId: 'steel_wood',
      inclineDeg: 30,
      blockMassKg: 2.0,
      panMassKg: staticHold.impendingUpwardPanMassKg + 0.5,
    });
    expect(slidingUp.motionState).toBe('SLIPPING_UP');
    expect(slidingUp.accelerationMps2).toBeGreaterThan(0);

    // KNOWN-BAD-RED: muKinetic > muStatic must fail
    const badMu = solveInclinedFriction({
      surfaceId: 'custom',
      muStatic: 0.2,
      muKinetic: 0.35,
      inclineDeg: 10,
      blockMassKg: 1.0,
    });
    expect(badMu.valid).toBe(false);

    // AMRD-09 drop & restitution inference
    const drop = solveRestitutionDrop({
      materialId: 'steel_steel',
      dropHeightM: 1.0,
      bounceCount: 3,
    });
    expect(drop.valid).toBe(true);
    const expectedE = RESTITUTION_PRESETS.steel_steel.restitutionE;
    expect(drop.firstReboundHeightM).toBeCloseTo(expectedE * expectedE, 6);
    const inferred = inferRestitutionFromHeights(1.0, drop.firstReboundHeightM);
    expect(inferred.valid).toBe(true);
    expect(inferred.restitutionE).toBeCloseTo(expectedE, 6);

    // KNOWN-BAD-RED: NaN bounceCount must fail cleanly instead of yielding empty array
    const nanBounce = solveRestitutionDrop({
      materialId: 'steel_steel',
      dropHeightM: 1.0,
      bounceCount: Number.NaN,
    });
    expect(nanBounce.valid).toBe(false);

    // KNOWN-BAD-RED: Passive rebound height exceeding drop height (over-unity energy!) fails
    const overUnity = inferRestitutionFromHeights(1.0, 1.05);
    expect(overUnity.valid).toBe(false);

    // AMRD-09 1D momentum & relative velocity impact check
    const col = solveDirectCollision({
      m1Kg: 2,
      u1Mps: 4,
      m2Kg: 3,
      u2Mps: -1,
      restitutionE: 0.6,
    });
    expect(col.valid).toBe(true);
    expect(col.momentumAfterKgMps).toBeCloseTo(col.momentumBeforeKgMps, 10);
    expect(col.effectiveRestitution).toBeCloseTo(0.6, 10);
    expect(col.kineticEnergyLostJ).toBeGreaterThan(0);

    // KNOWN-BAD-RED: Non-approaching spheres (u1 <= u2) cannot undergo head-on impact
    const nonApproaching = solveDirectCollision({
      m1Kg: 1.5,
      u1Mps: 1.0,
      m2Kg: 1.0,
      u2Mps: 2.5,
      restitutionE: 0.88,
    });
    expect(nonApproaching.valid).toBe(false);
    expect(nonApproaching.approaching).toBe(false);
  });

  it('solves AMRD-10 D-H Forward Kinematics, analytical 2R IK, SCARA & 6-DOF PUMA pose IK (< 1e-6 m) + antipodal & limit guards', () => {
    // 1. 2R planar analytical FK <-> IK round-trip (< 1e-10 m)
    const ik2r = solve2RPlanarIK(0.4, 0.3, 0.45, 0.25, 'down');
    expect(ik2r.valid).toBe(true);
    expect(ik2r.reachable).toBe(true);
    expect(ik2r.posErrorM).toBeLessThan(1e-10);

    // KNOWN-BAD-RED: Target outside workspace radius (0.70 m max) must report reachable: false
    const unreachable2r = solve2RPlanarIK(0.4, 0.3, 0.85, 0.0, 'down');
    expect(unreachable2r.reachable).toBe(false);
    expect(unreachable2r.posErrorM).toBeCloseTo(0.15, 6);

    // 2. 4-DOF SCARA prismatic joint FK & DLS IK round-trip (< 1e-6 m ROADMAP gate)
    const scara = ROBOT_DH_PRESETS.scara_rrpr.rows;
    const fkScara = solveForwardKinematics(scara, [45, -60, 0.18, 25]);
    expect(fkScara.valid).toBe(true);
    expect(fkScara.frames).toHaveLength(5);
    expect(fkScara.withinLimits).toBe(true);

    const ikScara = solveInverseKinematics(scara, { position: fkScara.endEffectorPos });
    expect(ikScara.valid).toBe(true);
    expect(ikScara.reachable).toBe(true);
    expect(ikScara.posErrorM).toBeLessThan(1e-6);

    // 3. 6-DOF PUMA full pose (position + RPY) round-trip (< 1e-6 m)
    const puma = ROBOT_DH_PRESETS.puma_6r.rows;
    const targetPoseFk = solveForwardKinematics(puma, [-35, 25, -55, 40, -25, 60]);
    expect(targetPoseFk.valid).toBe(true);
    const ikPuma = solveInverseKinematics(puma, {
      position: targetPoseFk.endEffectorPos,
      rpyDeg: targetPoseFk.endEffectorRpyDeg,
    });
    expect(ikPuma.valid).toBe(true);
    expect(ikPuma.reachable).toBe(true);
    expect(ikPuma.posErrorM).toBeLessThan(1e-6);
    expect(ikPuma.rotErrorRad).toBeLessThan(1e-5);

    // 4. KNOWN-BAD-RED regression: 180-deg antipodal wrist flip MUST NOT falsely exit at iter=0!
    const pumaSeed = puma.map((r, i) => ({ ...r, thetaDeg: [25, 40, -35, 10, 30, 0][i] }));
    const flippedTarget = solveForwardKinematics(puma, [25, 40, -35, 10, 30, 180]);
    const ikFlipped = solveInverseKinematics(pumaSeed, {
      position: flippedTarget.endEffectorPos,
      rpyDeg: flippedTarget.endEffectorRpyDeg,
    });
    expect(ikFlipped.valid).toBe(true);
    expect(ikFlipped.reachable).toBe(true);
    expect(ikFlipped.iterations).toBeGreaterThan(0);
    expect(ikFlipped.rotErrorRad).toBeLessThan(1e-5);

    // 5. Mechanical joint stop [0, 270] must clamp without wrapping 200 -> -160 deg
    const asym2R = [
      { jointType: 'R' as const, aM: 0.5, alphaDeg: 0, dM: 0, thetaDeg: 200, minVar: 0, maxVar: 270 },
      { jointType: 'R' as const, aM: 0.4, alphaDeg: 0, dM: 0, thetaDeg: 15, minVar: -150, maxVar: 150 },
    ];
    const target205 = solveForwardKinematics(asym2R, [205, 18]);
    const ik205 = solveInverseKinematics(asym2R, { position: target205.endEffectorPos });
    expect(ik205.valid).toBe(true);
    expect(ik205.reachable).toBe(true);
    expect(ik205.posErrorM).toBeLessThan(1e-6);
    expect(ik205.jointVars[0]).toBeGreaterThan(180);

    // 6. KNOWN-BAD-RED: Out-of-reach 6-DOF target flags reachable: false cleanly
    const unreachablePuma = solveInverseKinematics(puma, { position: [2.5, 0, 1.5] });
    expect(unreachablePuma.valid).toBe(true);
    expect(unreachablePuma.reachable).toBe(false);

    // 7. KNOWN-BAD-RED: Invalid NaN D-H parameters reject cleanly in both FK & IK
    const badRows = [{ ...scara[0], aM: Number.NaN }, ...scara.slice(1)];
    const badIk = solveInverseKinematics(badRows, { position: [0.3, 0.2, 0.1] });
    expect(badIk.valid).toBe(false);
    expect(badIk.reachable).toBe(false);

    // 8. KNOWN-BAD-RED: Joint limit violation detected in FK
    const overLimit = solveForwardKinematics(scara, [165, 0, 0.12, 0]);
    expect(overLimit.withinLimits).toBe(false);
    expect(overLimit.limitViolations.length).toBeGreaterThan(0);
  });

  it('evaluates AMRD-11/12 safe math expressions and rejects KNOWN-BAD-RED syntax/domain traps', () => {
    const comp = evaluateMathExpression('F * cos(rad(deg))', { F: 20, deg: 60 });
    expect(comp.ok).toBe(true);
    expect(comp.value).toBeCloseTo(10, 10);

    const rb = evaluateMathExpression('(w1 * (x1 - xA) + udl * L * (L / 2 - xA)) / (xB - xA)', {
      w1: 40, x1: 2, udl: 20, L: 6, xA: 0.5, xB: 5.5,
    });
    expect(rb.ok).toBe(true);
    expect(rb.value).toBeCloseTo((40 * 1.5 + 120 * 2.5) / 5.0, 10);

    // Unary & negative exponent precedence: -2^2 = -4, 2^-2 = 0.25
    expect(evaluateMathExpression('-2^2').value).toBeCloseTo(-4, 10);
    expect(evaluateMathExpression('2^-2').value).toBeCloseTo(0.25, 10);

    // KNOWN-BAD-RED: division by zero, unknown symbol, injection & prototype-chain escapes
    expect(evaluateMathExpression('w1 / (xB - xA)', { w1: 40, xA: 2, xB: 2 }).ok).toBe(false);
    expect(evaluateMathExpression('window_alert + 1', {}).ok).toBe(false);
    expect(evaluateMathExpression('constructor(5) + 0', {}).ok).toBe(false);
    expect(evaluateMathExpression('toString', {}).ok).toBe(false);
    expect(evaluateMathExpression('', {}).ok).toBe(false);

    // KNOWN-BAD-RED: Vector parity must reject sin/cos swaps & radian angle bugs even when |R| matches!
    const validVec = evaluateVectorAlgorithmParity(
      [{ magnitudeN: 10, angleDeg: 30 }],
      {
        fxExpr: 'F * cos(rad(deg))',
        fyExpr: 'F * sin(rad(deg))',
        resultantExpr: 'hypot(sumFx, sumFy)',
        angleExpr: 'deg(atan2(sumFy, sumFx))',
      },
    );
    expect(validVec.matched).toBe(true);
    const swappedSinCos = evaluateVectorAlgorithmParity(
      [{ magnitudeN: 10, angleDeg: 30 }],
      {
        fxExpr: 'F * sin(rad(deg))',
        fyExpr: 'F * cos(rad(deg))',
        resultantExpr: 'hypot(sumFx, sumFy)',
        angleExpr: 'deg(atan2(sumFy, sumFx))',
      },
    );
    expect(swappedSinCos.matched).toBe(false);
    const radAngleBug = evaluateVectorAlgorithmParity(
      [{ magnitudeN: 10, angleDeg: 30 }],
      {
        fxExpr: 'F * cos(rad(deg))',
        fyExpr: 'F * sin(rad(deg))',
        resultantExpr: 'hypot(sumFx, sumFy)',
        angleExpr: 'atan2(sumFy, sumFx)',
      },
    );
    expect(radAngleBug.matched).toBe(false);

    const beamValid = evaluateBeamAlgorithmParity({
      lengthM: 6, supportAXM: 0.5, supportBXM: 5.5, w1N: 50, x1M: 2, w2N: 70, x2M: 4, udlNpm: 15,
      rbExpr: '(w1 * (x1 - xA) + w2 * (x2 - xA) + udl * L * (L / 2 - xA)) / (xB - xA)',
      raExpr: 'w1 + w2 + udl * L - Rb',
    });
    expect(beamValid.matched).toBe(true);
  });
});
