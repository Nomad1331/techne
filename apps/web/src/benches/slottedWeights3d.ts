import * as THREE from 'three';

export type SlottedDenominationG = 50 | 100 | 200;

export interface SlottedWeightRig {
  group: THREE.Group;
  stemLen: number;
  panY: number;
  hookMesh: THREE.Mesh;
  stemMesh: THREE.Mesh;
  baseDiscMesh: THREE.Mesh;
  plates: Array<{
    container: THREE.Group;
    disc: THREE.Mesh;
    slot: THREE.Mesh;
    band: THREE.Mesh;
  }>;
  dispose: () => void;
}

const MAX_VISUAL_PLATES = 10;

/**
 * Decomposes a physical force (in Newtons) or mass (in kg) into lab-standard
 * silver slotted weights (200 g, 100 g, 50 g), capping the stack cleanly for large loads.
 */
export function decomposeSlottedMassGrams(totalGrams: number, maxPlates = MAX_VISUAL_PLATES): SlottedDenominationG[] {
  const rounded = Math.max(0, Math.round(totalGrams / 50) * 50);
  if (rounded === 0) return [];
  // Hanger carrier itself accounts for the first 50g; extra slotted plates represent removable mass above 50g (or at least one 50g plate if >= 50g so light weights still look populated).
  let rem = rounded <= 50 ? 50 : rounded - 50;
  // Choose coarse step up front when load is high (> 1.6 kg) so stack height stays physical on stem
  const out: SlottedDenominationG[] = [];
  while (rem >= 200 && out.length < maxPlates) {
    out.push(200);
    rem -= 200;
  }
  while (rem >= 100 && out.length < maxPlates) {
    out.push(100);
    rem -= 100;
  }
  while (rem >= 50 && out.length < maxPlates) {
    out.push(50);
    rem -= 50;
  }
  if (out.length === 0) out.push(50);
  return out;
}

/**
 * Builds a realistic lab slotted-mass hanger + silver 50g/100g/200g disc stack.
 * Local origin `(0, 0, 0)` is the top suspension hook eyelet so attaching the
 * group at any cord end, S-hook, or stirrup tip aligns naturally along `-Y`.
 */
export function createSlottedWeightRig(opts?: {
  radius?: number;
  stemLen?: number;
  accentColor?: number;
}): SlottedWeightRig {
  const r = opts?.radius ?? 0.088;
  const stemLen = opts?.stemLen ?? 0.25;
  const panY = -stemLen;

  const group = new THREE.Group();
  const localGeos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];

  const rigMaterials = {
    chrome: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 }),
    silver200: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.86, roughness: 0.25 }),
    silver100: new THREE.MeshStandardMaterial({ color: 0xd8e0ea, metalness: 0.88, roughness: 0.22 }),
    silver50: new THREE.MeshStandardMaterial({ color: 0xe6edf5, metalness: 0.88, roughness: 0.2 }),
    slotDark: new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.25, roughness: 0.85 }),
    band200: new THREE.MeshBasicMaterial({ color: 0x334155 }),
    band100: new THREE.MeshBasicMaterial({ color: 0x475569 }),
    band50: new THREE.MeshBasicMaterial({ color: 0x64748b }),
  };
  localMats.push(...Object.values(rigMaterials));

  const accentMat =
    opts?.accentColor !== undefined
      ? new THREE.MeshStandardMaterial({ color: opts.accentColor, roughness: 0.35, metalness: 0.6 })
      : rigMaterials.chrome;
  if (opts?.accentColor !== undefined) localMats.push(accentMat);

  // Top suspension hook / eyelet collar
  const hookGeo = new THREE.TorusGeometry(Math.max(0.016, r * 0.2), Math.max(0.0045, r * 0.055), 8, 16, Math.PI * 1.45);
  localGeos.push(hookGeo);
  const hookMesh = new THREE.Mesh(hookGeo, accentMat);
  hookMesh.position.set(0, -Math.max(0.012, r * 0.16), 0);
  hookMesh.rotation.z = -Math.PI * 0.22;

  // Vertical polished steel hanger stem from hook down to bottom pan
  const stemGeo = new THREE.CylinderGeometry(Math.max(0.007, r * 0.085), Math.max(0.007, r * 0.085), stemLen - 0.015, 10);
  localGeos.push(stemGeo);
  const stemMesh = new THREE.Mesh(stemGeo, rigMaterials.chrome);
  stemMesh.position.set(0, -stemLen * 0.5 - 0.006, 0);

  // Flared silver bottom carrier base (50g hanger carrier)
  const baseGeo = new THREE.CylinderGeometry(r * 1.06, r * 1.12, 0.018, 22);
  localGeos.push(baseGeo);
  const baseDiscMesh = new THREE.Mesh(baseGeo, rigMaterials.silver50);
  baseDiscMesh.position.set(0, panY + 0.009, 0);
  baseDiscMesh.castShadow = true;

  // Optional crisp colored collar ring right below top eyelet so user identifies F1..F6 / W1..W2 cleanly while discs stay pure brushed silver
  if (opts?.accentColor !== undefined) {
    const tagGeo = new THREE.CylinderGeometry(r * 0.26, r * 0.26, 0.016, 12);
    localGeos.push(tagGeo);
    const tagCollar = new THREE.Mesh(tagGeo, accentMat);
    tagCollar.position.set(0, -Math.max(0.036, r * 0.42), 0);
    group.add(tagCollar);
  }

  group.add(hookMesh, stemMesh, baseDiscMesh);

  // Shared slotted disc unit geometries normalized to height = 1
  const unitDiscGeo = new THREE.CylinderGeometry(r, r, 1, 24);
  const unitSlotGeo = new THREE.BoxGeometry(r * 0.24, 1.02, r * 0.58);
  const unitBandGeo = new THREE.CylinderGeometry(r * 1.012, r * 1.012, 0.16, 24, 1, true);
  localGeos.push(unitDiscGeo, unitSlotGeo, unitBandGeo);

  const plates: SlottedWeightRig['plates'] = [];

  for (let i = 0; i < MAX_VISUAL_PLATES; i++) {
    const container = new THREE.Group();
    const disc = new THREE.Mesh(unitDiscGeo, rigMaterials.silver100);
    disc.castShadow = true;
    // Keyhole slot groove opening facing front-right so stack clearly reads as slotted lab plates
    const slot = new THREE.Mesh(unitSlotGeo, rigMaterials.slotDark);
    slot.position.set(0, 0, r * 0.28);
    const band = new THREE.Mesh(unitBandGeo, rigMaterials.band100);
    band.position.set(0, 0.36, 0);
    container.add(disc, slot, band);
    container.userData.rigMaterials = rigMaterials;
    container.visible = false;
    group.add(container);
    plates.push({ container, disc, slot, band });
  }

  const dispose = () => {
    for (const g of localGeos) g.dispose();
    for (const m of localMats) m.dispose();
  };
  group.userData.disposeSlottedRig = dispose;

  return {
    group,
    stemLen,
    panY,
    hookMesh,
    stemMesh,
    baseDiscMesh,
    plates,
    dispose,
  };
}

/**
 * Updates visibility and stack height of brushed silver 50g / 100g / 200g slotted plates.
 */
export function updateSlottedWeightRig(
  rig: SlottedWeightRig,
  forceN: number,
  options?: { isKg?: boolean; hideWhenZero?: boolean },
) {
  const hideWhenZero = options?.hideWhenZero ?? true;
  if (hideWhenZero && forceN <= 1e-4) {
    rig.group.visible = false;
    return;
  }
  rig.group.visible = true;

  const grams = options?.isKg ? forceN * 1000 : (forceN / 9.81) * 1000;
  const spec = decomposeSlottedMassGrams(grams, rig.plates.length);

  // Compute natural thicknesses so stacked discs never climb past the top eyelet collar
  const availH = Math.max(0.08, rig.stemLen - 0.055);
  const rawHeights = spec.map((d) => (d === 200 ? 0.028 : d === 100 ? 0.019 : 0.012));
  const rawSum = rawHeights.reduce((a, b) => a + b + 0.0022, 0);
  const hScale = rawSum > availH ? availH / rawSum : 1;

  let curY = rig.panY + 0.0185;
  for (let i = 0; i < rig.plates.length; i++) {
    const p = rig.plates[i];
    const denom = spec[i];
    if (!denom) {
      p.container.visible = false;
      continue;
    }
    p.container.visible = true;
    const h = rawHeights[i] * hScale;
    const radScale = denom === 200 ? 1.0 : denom === 100 ? 0.94 : 0.87;
    const rigMats = p.container.userData.rigMaterials as Record<string, THREE.Material>;
    p.disc.material = denom === 200 ? rigMats.silver200 : denom === 100 ? rigMats.silver100 : rigMats.silver50;
    p.band.material = denom === 200 ? rigMats.band200 : denom === 100 ? rigMats.band100 : rigMats.band50;
    p.container.scale.set(radScale, h, radScale);
    p.container.position.set(0, curY + h * 0.5, 0);
    // Alternate slot notch rotation slightly like a lab student alternating slotted discs on the hanger stem!
    p.container.rotation.y = (i % 2 === 0 ? 0.22 : -0.35);
    curY += h + 0.0022 * hScale;
  }
}
