const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export type FrictionSurfacePairId =
  | 'wood_wood'
  | 'steel_wood'
  | 'brass_steel'
  | 'glass_glass'
  | 'custom';

export interface FrictionSurfaceSpec {
  id: FrictionSurfacePairId;
  label: string;
  muStatic: number;
  muKinetic: number;
}

export const FRICTION_SURFACE_PRESETS: Record<FrictionSurfacePairId, FrictionSurfaceSpec> = {
  wood_wood: { id: 'wood_wood', label: 'Oak Block on Wood Plane', muStatic: 0.42, muKinetic: 0.28 },
  steel_wood: { id: 'steel_wood', label: 'Steel Block on Wood Plane', muStatic: 0.45, muKinetic: 0.30 },
  brass_steel: { id: 'brass_steel', label: 'Brass Block on Steel Plane', muStatic: 0.35, muKinetic: 0.22 },
  glass_glass: { id: 'glass_glass', label: 'Glass Slider on Glass Plate', muStatic: 0.90, muKinetic: 0.40 },
  custom: { id: 'custom', label: 'Custom Surface Pair', muStatic: 0.40, muKinetic: 0.25 },
};

export interface InclinedFrictionInput {
  surfaceId: FrictionSurfacePairId;
  /** Optional custom muStatic / muKinetic overrides (required/used when surfaceId === 'custom' or explicitly set). */
  muStatic?: number;
  muKinetic?: number;
  /** Inclination angle in degrees [0, 85]. */
  inclineDeg: number;
  /** Sliding block mass in kg (> 0). */
  blockMassKg: number;
  /** Hanging pan mass over top pulley pulling up-incline in kg (>= 0, default 0 for angle-of-repose test). */
  panMassKg?: number;
  gravityMps2?: number;
}

export type FrictionMotionState = 'STATIC' | 'SLIPPING_UP' | 'SLIPPING_DOWN';

export interface InclinedFrictionResult {
  valid: boolean;
  reason?: string;
  muStatic: number;
  muKinetic: number;
  inclineDeg: number;
  normalForceN: number;
  weightDownSlopeN: number;
  panPullUpSlopeN: number;
  /** Limiting static friction threshold mu_s * N in Newtons. */
  limitingFrictionN: number;
  /** Kinetic friction magnitude mu_k * N in Newtons. */
  kineticFrictionN: number;
  /** Actual static or kinetic friction signed along +up-slope (-downward when opposing up motion, +upward when opposing down). */
  frictionForceUpSlopeN: number;
  /** Angle of repose atan(mu_s) in degrees where panless block begins to slip down-slope. */
  angleOfReposeDeg: number;
  /** Minimum pan mass (kg) needed to break static equilibrium upward (at fixed inclineDeg). */
  impendingUpwardPanMassKg: number;
  /** Net force magnitude along the ramp during motion (0 when static). */
  netForceUpSlopeN: number;
  /** Tangential acceleration along ramp in m/s^2 (>0 up-slope, <0 down-slope, 0 static). */
  accelerationMps2: number;
  motionState: FrictionMotionState;
}

/**
 * Evaluates Coulomb static & kinetic dry friction on an inclined plane (AMRD-08).
 * Supports both angle-of-repose testing (panMassKg = 0) and pulley-pan up-slope traction experiments.
 */
export function solveInclinedFriction(input: InclinedFrictionInput): InclinedFrictionResult {
  const g = input.gravityMps2 ?? 9.81;
  const panMassKg = input.panMassKg ?? 0;
  const preset = FRICTION_SURFACE_PRESETS[input.surfaceId];
  const muStatic = input.muStatic ?? preset.muStatic;
  const muKinetic = input.muKinetic ?? preset.muKinetic;

  const invalid = (reason: string): InclinedFrictionResult => ({
    valid: false,
    reason,
    muStatic: 0,
    muKinetic: 0,
    inclineDeg: input.inclineDeg,
    normalForceN: 0,
    weightDownSlopeN: 0,
    panPullUpSlopeN: 0,
    limitingFrictionN: 0,
    kineticFrictionN: 0,
    frictionForceUpSlopeN: 0,
    angleOfReposeDeg: 0,
    impendingUpwardPanMassKg: 0,
    netForceUpSlopeN: 0,
    accelerationMps2: 0,
    motionState: 'STATIC',
  });

  if (
    !Number.isFinite(input.inclineDeg) ||
    !Number.isFinite(input.blockMassKg) ||
    !Number.isFinite(panMassKg) ||
    !Number.isFinite(g) ||
    !Number.isFinite(muStatic) ||
    !Number.isFinite(muKinetic)
  ) {
    return invalid('All friction inputs must be finite numbers.');
  }
  if (input.inclineDeg < 0 || input.inclineDeg > 85) {
    return invalid('inclineDeg must lie within [0, 85] degrees.');
  }
  if (input.blockMassKg <= 0 || panMassKg < 0 || g <= 0) {
    return invalid('blockMassKg and g must be > 0, and panMassKg >= 0.');
  }
  if (muStatic < 0 || muKinetic < 0 || muKinetic > muStatic + 1e-9) {
    return invalid('Friction coefficients must satisfy 0 <= muKinetic <= muStatic.');
  }

  const rad = input.inclineDeg * DEG_TO_RAD;
  const weightN = input.blockMassKg * g;
  const normalForceN = weightN * Math.cos(rad);
  const weightDownSlopeN = weightN * Math.sin(rad);
  const panPullUpSlopeN = panMassKg * g;

  const limitingFrictionN = muStatic * normalForceN;
  const kineticFrictionN = muKinetic * normalForceN;
  const angleOfReposeDeg = Math.atan(muStatic) * RAD_TO_DEG;
  const impendingUpwardPanMassKg = (weightDownSlopeN + limitingFrictionN) / g;

  // Driving force along +up-slope without friction:
  const drivingUpN = panPullUpSlopeN - weightDownSlopeN;
  const totalInertialMassKg = input.blockMassKg + panMassKg;

  let motionState: FrictionMotionState = 'STATIC';
  let frictionForceUpSlopeN = -drivingUpN;
  let netForceUpSlopeN = 0;
  let accelerationMps2 = 0;

  if (drivingUpN > limitingFrictionN + 1e-9) {
    motionState = 'SLIPPING_UP';
    frictionForceUpSlopeN = -kineticFrictionN;
    netForceUpSlopeN = drivingUpN - kineticFrictionN;
    accelerationMps2 = netForceUpSlopeN / totalInertialMassKg;
  } else if (-drivingUpN > limitingFrictionN + 1e-9) {
    motionState = 'SLIPPING_DOWN';
    frictionForceUpSlopeN = kineticFrictionN;
    netForceUpSlopeN = drivingUpN + kineticFrictionN;
    accelerationMps2 = netForceUpSlopeN / totalInertialMassKg;
  }

  return {
    valid: true,
    muStatic,
    muKinetic,
    inclineDeg: input.inclineDeg,
    normalForceN,
    weightDownSlopeN,
    panPullUpSlopeN,
    limitingFrictionN,
    kineticFrictionN,
    frictionForceUpSlopeN,
    angleOfReposeDeg,
    impendingUpwardPanMassKg,
    netForceUpSlopeN,
    accelerationMps2,
    motionState,
  };
}

export type RestitutionMaterialId =
  | 'steel_steel'
  | 'glass_marble'
  | 'rubber_steel'
  | 'brass_wood'
  | 'putty'
  | 'custom';

export interface RestitutionMaterialSpec {
  id: RestitutionMaterialId;
  label: string;
  restitutionE: number;
}

export const RESTITUTION_PRESETS: Record<RestitutionMaterialId, RestitutionMaterialSpec> = {
  steel_steel: { id: 'steel_steel', label: 'Hardened Steel on Steel Anvil', restitutionE: 0.88 },
  glass_marble: { id: 'glass_marble', label: 'Glass Sphere on Marble Slab', restitutionE: 0.82 },
  rubber_steel: { id: 'rubber_steel', label: 'Elastomer Sphere on Steel Plate', restitutionE: 0.72 },
  brass_wood: { id: 'brass_wood', label: 'Brass Bob on Hardwood', restitutionE: 0.52 },
  putty: { id: 'putty', label: 'Lead / Putty Inelastic Impact', restitutionE: 0.08 },
  custom: { id: 'custom', label: 'Custom Pair', restitutionE: 0.75 },
};

export interface RestitutionDropInput {
  materialId: RestitutionMaterialId;
  restitutionE?: number;
  dropHeightM: number;
  massKg?: number;
  bounceCount?: number;
  gravityMps2?: number;
}

export interface RestitutionDropResult {
  valid: boolean;
  reason?: string;
  restitutionE: number;
  dropHeightM: number;
  firstReboundHeightM: number;
  bounceHeightsM: number[];
  impactVelocityMps: number;
  reboundVelocityMps: number;
  energyLossFraction: number;
  totalTravelDistanceM: number | null;
}

/**
 * Computes free-fall anvil rebound heights & kinetic energy loss for AMRD-09:
 * h_k = h_1 * e^(2k), e = sqrt(h_2 / h_1).
 */
export function solveRestitutionDrop(input: RestitutionDropInput): RestitutionDropResult {
  const g = input.gravityMps2 ?? 9.81;
  const rawBounceCount = input.bounceCount ?? 5;
  const e = input.restitutionE ?? RESTITUTION_PRESETS[input.materialId].restitutionE;

  const invalid = (reason: string): RestitutionDropResult => ({
    valid: false,
    reason,
    restitutionE: 0,
    dropHeightM: input.dropHeightM,
    firstReboundHeightM: 0,
    bounceHeightsM: [],
    impactVelocityMps: 0,
    reboundVelocityMps: 0,
    energyLossFraction: 0,
    totalTravelDistanceM: null,
  });

  if (!Number.isFinite(input.dropHeightM) || !Number.isFinite(e) || !Number.isFinite(g) || !Number.isFinite(rawBounceCount)) {
    return invalid('Drop parameters and bounceCount must be finite numbers.');
  }
  const bounceCount = Math.max(1, Math.min(20, Math.round(rawBounceCount)));
  if (input.dropHeightM <= 0 || g <= 0) {
    return invalid('dropHeightM and gravityMps2 must be strictly > 0.');
  }
  if (e < 0 || e > 1) {
    return invalid('Coefficient of restitution e must lie in [0, 1].');
  }

  const bounceHeightsM: number[] = [];
  for (let k = 1; k <= bounceCount; k++) {
    bounceHeightsM.push(input.dropHeightM * Math.pow(e, 2 * k));
  }

  const impactVelocityMps = Math.sqrt(2 * g * input.dropHeightM);
  const reboundVelocityMps = e * impactVelocityMps;
  const energyLossFraction = 1 - e * e;
  const totalTravelDistanceM =
    e < 1 - 1e-9 ? input.dropHeightM * ((1 + e * e) / (1 - e * e)) : null;

  return {
    valid: true,
    restitutionE: e,
    dropHeightM: input.dropHeightM,
    firstReboundHeightM: bounceHeightsM[0],
    bounceHeightsM,
    impactVelocityMps,
    reboundVelocityMps,
    energyLossFraction,
    totalTravelDistanceM,
  };
}

/**
 * Infers e = sqrt(h2 / h1) from measured drop & rebound heights, rejecting impossible h2 > h1 measurements.
 */
export function inferRestitutionFromHeights(
  dropHeightM: number,
  reboundHeightM: number,
): { valid: boolean; restitutionE: number; reason?: string } {
  if (!Number.isFinite(dropHeightM) || !Number.isFinite(reboundHeightM) || dropHeightM <= 0 || reboundHeightM < 0) {
    return { valid: false, restitutionE: 0, reason: 'Heights must satisfy dropHeightM > 0 and reboundHeightM >= 0.' };
  }
  if (reboundHeightM > dropHeightM + 1e-9) {
    return {
      valid: false,
      restitutionE: 0,
      reason: 'Unphysical measurement: passive reboundHeightM cannot exceed dropHeightM (e > 1 violates energy conservation).',
    };
  }
  return {
    valid: true,
    restitutionE: Math.sqrt(Math.min(dropHeightM, reboundHeightM) / dropHeightM),
  };
}

export interface DirectCollisionInput {
  m1Kg: number;
  u1Mps: number;
  m2Kg: number;
  u2Mps: number;
  restitutionE: number;
}

export interface DirectCollisionResult {
  valid: boolean;
  reason?: string;
  approaching: boolean;
  v1Mps: number;
  v2Mps: number;
  momentumBeforeKgMps: number;
  momentumAfterKgMps: number;
  kineticEnergyBeforeJ: number;
  kineticEnergyAfterJ: number;
  kineticEnergyLostJ: number;
  impulseNs: number;
  /** Checks (v2 - v1) / (u1 - u2) matches e (when approaching u1 != u2). */
  effectiveRestitution: number | null;
}

/**
 * Solves 1D central head-on impact of two spheres (Newton's Cradle / ballistic collision, AMRD-09).
 */
export function solveDirectCollision(input: DirectCollisionInput): DirectCollisionResult {
  const invalid = (reason: string): DirectCollisionResult => ({
    valid: false,
    reason,
    approaching: false,
    v1Mps: 0,
    v2Mps: 0,
    momentumBeforeKgMps: 0,
    momentumAfterKgMps: 0,
    kineticEnergyBeforeJ: 0,
    kineticEnergyAfterJ: 0,
    kineticEnergyLostJ: 0,
    impulseNs: 0,
    effectiveRestitution: null,
  });

  const { m1Kg, u1Mps, m2Kg, u2Mps, restitutionE } = input;
  if (
    !Number.isFinite(m1Kg) ||
    !Number.isFinite(m2Kg) ||
    !Number.isFinite(u1Mps) ||
    !Number.isFinite(u2Mps) ||
    !Number.isFinite(restitutionE)
  ) {
    return invalid('All collision inputs must be finite.');
  }
  if (m1Kg <= 0 || m2Kg <= 0) {
    return invalid('Both masses must be strictly > 0.');
  }
  if (restitutionE < 0 || restitutionE > 1) {
    return invalid('restitutionE must lie in [0, 1].');
  }
  const approachSpeed = u1Mps - u2Mps;
  if (approachSpeed <= 1e-6) {
    return {
      valid: false,
      reason: 'Left sphere u₁ must exceed right sphere u₂ (u₁ > u₂) for 1D head-on impact.',
      approaching: false,
      v1Mps: u1Mps,
      v2Mps: u2Mps,
      momentumBeforeKgMps: m1Kg * u1Mps + m2Kg * u2Mps,
      momentumAfterKgMps: m1Kg * u1Mps + m2Kg * u2Mps,
      kineticEnergyBeforeJ: 0.5 * m1Kg * u1Mps * u1Mps + 0.5 * m2Kg * u2Mps * u2Mps,
      kineticEnergyAfterJ: 0.5 * m1Kg * u1Mps * u1Mps + 0.5 * m2Kg * u2Mps * u2Mps,
      kineticEnergyLostJ: 0,
      impulseNs: 0,
      effectiveRestitution: null,
    };
  }

  const totalMass = m1Kg + m2Kg;
  const v1Mps = (m1Kg * u1Mps + m2Kg * u2Mps + m2Kg * restitutionE * (u2Mps - u1Mps)) / totalMass;
  const v2Mps = (m1Kg * u1Mps + m2Kg * u2Mps + m1Kg * restitutionE * (u1Mps - u2Mps)) / totalMass;

  const momentumBeforeKgMps = m1Kg * u1Mps + m2Kg * u2Mps;
  const momentumAfterKgMps = m1Kg * v1Mps + m2Kg * v2Mps;
  const kineticEnergyBeforeJ = 0.5 * m1Kg * u1Mps * u1Mps + 0.5 * m2Kg * u2Mps * u2Mps;
  const kineticEnergyAfterJ = 0.5 * m1Kg * v1Mps * v1Mps + 0.5 * m2Kg * v2Mps * v2Mps;
  const kineticEnergyLostJ = Math.max(0, kineticEnergyBeforeJ - kineticEnergyAfterJ);
  const impulseNs = m2Kg * (v2Mps - u2Mps);
  const effectiveRestitution = (v2Mps - v1Mps) / approachSpeed;

  return {
    valid: true,
    approaching: true,
    v1Mps,
    v2Mps,
    momentumBeforeKgMps,
    momentumAfterKgMps,
    kineticEnergyBeforeJ,
    kineticEnergyAfterJ,
    kineticEnergyLostJ,
    impulseNs,
    effectiveRestitution,
  };
}
