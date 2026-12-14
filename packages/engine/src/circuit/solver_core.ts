import {
  DEVICE_GMIN,
  THERMAL_VOLTAGE_V,
  evaluateDiode,
  evaluateNmos,
  evaluateNpnBjt,
  evaluatePhotodiode,
  evaluateZenerJunction,
  limitJunctionVoltage,
  limitZenerVoltage,
} from './devices.js';
import { DenseMatrixSystem } from './linear_system.js';
import type {
  CircuitDiagnostic,
  CompiledComponent,
  CompiledNetlist,
  DCVoltageSourceComponent,
  DMMProbeComponent,
  DmmMode,
  NetId,
} from './types.js';

export type SupplyOperatingMode = 'CV' | 'CC' | 'FUSE_BLOWN' | 'OPEN';

export interface SupplyState {
  componentId: string;
  channelId?: string;
  mode: SupplyOperatingMode;
  setVoltageV: number;
  terminalVoltageV: number;
  /** Current flowing OUT of positive terminal (+) into external circuit. */
  outputCurrentA: number;
  currentLimitA?: number;
  fuseBlown: boolean;
}

export interface DmmReading {
  componentId: string;
  mode: DmmMode;
  value: number;
  unit: 'V' | 'uA' | 'mA' | 'A' | 'Ohm' | 'OFF';
  fuseBlown: boolean;
  overloadWarning: boolean;
}

export interface GalvanicIsland {
  id: string;
  referenceNet: NetId;
  nets: NetId[];
}

export interface NonlinearDeviceState {
  componentId: string;
  kind: 'diode' | 'zener' | 'photodiode' | 'bjt_npn' | 'mosfet_n';
  region: string;
  voltages: Record<string, number>;
  currents: Record<string, number>;
}

export interface DCSolution {
  converged: boolean;
  nodeVoltages: Record<NetId, number>;
  branchCurrents: Record<string, number>;
  branchPowers: Record<string, number>;
  supplyStates: Record<string, SupplyState>;
  dmmReadings: Record<string, DmmReading>;
  islands: GalvanicIsland[];
  kclMaxResidualA: number;
  tellegenPowerErrorW: number;
  diagnostics: CircuitDiagnostic[];
}

export interface NonlinearDCSolution extends DCSolution {
  nrIterations: number;
  deviceStates: Record<string, NonlinearDeviceState>;
}

export interface NonlinearSolveOptions {
  maxIterations?: number;
  vTol?: number;
  iTol?: number;
  initialVoltages?: Record<NetId, number>;
  reactiveCompanions?: Array<{
    componentId: string;
    nets: [NetId, NetId];
    gEq: number;
    iEq: number;
  }>;
  sourceScale?: number;
  /** When true, rejects circuits containing nonlinear semiconductor components. */
  linearOnly?: boolean;
}

export const DMM_IMPEDANCES = {
  VOLTMETER_OHMS: 1e7,
  UA_SHUNT_OHMS: 100,
  MA_SHUNT_OHMS: 1,
  TEN_A_SHUNT_OHMS: 0.05,
  OHMMETER_TEST_CURRENT_A: 1e-3,
  VOMA_FUSE_LIMIT_A: 0.4,
  TEN_A_FUSE_LIMIT_A: 10.0,
} as const;

export const INDUCTOR_DC_RESISTANCE_OHMS = 1e-4;

export function getDmmShuntResistance(mode: DmmMode): number | null {
  switch (mode) {
    case 'DC_VOLTS':
    case 'AC_VOLTS':
      return DMM_IMPEDANCES.VOLTMETER_OHMS;
    case 'DC_UA':
      return DMM_IMPEDANCES.UA_SHUNT_OHMS;
    case 'DC_MA':
      return DMM_IMPEDANCES.MA_SHUNT_OHMS;
    case 'DC_10A':
      return DMM_IMPEDANCES.TEN_A_SHUNT_OHMS;
    case 'OFF':
    case 'OHMS':
    case 'DIODE':
      return null;
  }
}

export function dmmFuseThreshold(mode: DmmMode): number | null {
  if (mode === 'DC_UA' || mode === 'DC_MA') return DMM_IMPEDANCES.VOMA_FUSE_LIMIT_A;
  if (mode === 'DC_10A') return DMM_IMPEDANCES.TEN_A_FUSE_LIMIT_A;
  return null;
}

export function computeDmmReading(
  dmm: DMMProbeComponent,
  dv: number,
  fuseBlown: boolean,
  islandHasExternalPower = false,
): DmmReading {
  if (fuseBlown) {
    return { componentId: dmm.id, mode: dmm.mode, value: 0, unit: 'OFF', fuseBlown: true, overloadWarning: true };
  }
  switch (dmm.mode) {
    case 'OFF':
      return { componentId: dmm.id, mode: 'OFF', value: 0, unit: 'OFF', fuseBlown: false, overloadWarning: false };
    case 'DC_VOLTS':
    case 'AC_VOLTS':
      return { componentId: dmm.id, mode: dmm.mode, value: dv, unit: 'V', fuseBlown: false, overloadWarning: false };
    case 'DC_UA':
      return {
        componentId: dmm.id,
        mode: 'DC_UA',
        value: (dv / DMM_IMPEDANCES.UA_SHUNT_OHMS) * 1e6,
        unit: 'uA',
        fuseBlown: false,
        overloadWarning: false,
      };
    case 'DC_MA':
      return {
        componentId: dmm.id,
        mode: 'DC_MA',
        value: (dv / DMM_IMPEDANCES.MA_SHUNT_OHMS) * 1e3,
        unit: 'mA',
        fuseBlown: false,
        overloadWarning: false,
      };
    case 'DC_10A':
      return {
        componentId: dmm.id,
        mode: 'DC_10A',
        value: dv / DMM_IMPEDANCES.TEN_A_SHUNT_OHMS,
        unit: 'A',
        fuseBlown: false,
        overloadWarning: false,
      };
    case 'OHMS':
    case 'DIODE': {
      const iInternal = dv / DMM_IMPEDANCES.VOLTMETER_OHMS;
      const iExt = DMM_IMPEDANCES.OHMMETER_TEST_CURRENT_A - iInternal;
      const rMeasured = iExt > 1e-12 ? dv / iExt : Number.POSITIVE_INFINITY;
      const isOpenProbe = !islandHasExternalPower && (iExt <= 1e-6 || rMeasured > 5e6);
      const overloadWarning = islandHasExternalPower && (dv < -0.1 || Math.abs(dv) > 0.25);
      const value =
        dmm.mode === 'DIODE'
          ? isOpenProbe || (!islandHasExternalPower && (dv > 3.2 || dv < -3.2))
            ? Number.POSITIVE_INFINITY
            : dv
          : isOpenProbe
            ? Number.POSITIVE_INFINITY
            : rMeasured;
      return {
        componentId: dmm.id,
        mode: dmm.mode,
        value,
        unit: dmm.mode === 'DIODE' ? 'V' : 'Ohm',
        fuseBlown: false,
        overloadWarning,
      };
    }
  }
}

export function discoverGalvanicIslands(
  netlist: CompiledNetlist,
  inactiveIds: Set<string>,
  activeComponents?: CompiledComponent[],
): GalvanicIsland[] {
  const comps = activeComponents ?? netlist.components;
  const adj = new Map<NetId, Set<NetId>>();
  for (const net of netlist.nets) adj.set(net, new Set());

  const link = (a: NetId, b: NetId) => {
    adj.get(a)?.add(b);
    adj.get(b)?.add(a);
  };

  for (const { component, nets } of comps) {
    if (inactiveIds.has(component.id)) continue;
    if (component.kind === 'switch' || component.kind === 'capacitor') continue;
    if (component.kind === 'dmm' && component.mode === 'OFF') continue;

    if (nets.length === 2) {
      link(nets[0], nets[1]);
    } else if (nets.length === 3) {
      link(nets[0], nets[1]);
      link(nets[1], nets[2]);
      link(nets[0], nets[2]);
    }
  }

  const visited = new Set<NetId>();
  const islands: GalvanicIsland[] = [];
  let islandIdx = 1;

  for (const start of netlist.nets) {
    if (visited.has(start)) continue;
    const queue = [start];
    visited.add(start);
    const members: NetId[] = [];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      members.push(curr);
      for (const nxt of adj.get(curr) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    const memberSet = new Set(members);
    let refNet = members[0];
    const ch1Neg = netlist.terminalToNet['PHY8240D:CH1-'];
    const ch2Neg = netlist.terminalToNet['PHY8240D:CH2-'];
    if (ch1Neg && memberSet.has(ch1Neg)) {
      refNet = ch1Neg;
    } else if (ch2Neg && memberSet.has(ch2Neg)) {
      refNet = ch2Neg;
    } else {
      for (const { component, nets } of comps) {
        if (component.kind === 'dc_voltage_source' && !inactiveIds.has(component.id) && memberSet.has(nets[1])) {
          refNet = nets[1];
          break;
        }
      }
    }

    islands.push({
      id: `ISLAND_${islandIdx++}`,
      referenceNet: refNet,
      nets: members,
    });
  }

  return islands;
}

export function detectIdealVoltageLoops(
  components: CompiledComponent[],
  forcedCurrentMode: Set<string>,
  blownSources: Set<string>,
): CircuitDiagnostic[] {
  const diagnostics: CircuitDiagnostic[] = [];
  const adj = new Map<NetId, Array<{ to: NetId; emf: number; compId: string }>>();

  const addEdge = (a: NetId, b: NetId, emf: number, compId: string) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ to: b, emf, compId });
    adj.get(b)!.push({ to: a, emf: -emf, compId });
  };

  for (const { component, nets } of components) {
    if (component.kind !== 'dc_voltage_source') continue;
    if (blownSources.has(component.id) || component.fuseBlown) continue;
    if (forcedCurrentMode.has(component.id)) continue;
    const rint = component.internalResistanceOhms ?? 0;
    if (rint > 0) continue;

    const [pPos, pNeg] = nets;
    if (pPos === pNeg) {
      diagnostics.push({
        code: 'IDEAL_VOLTAGE_LOOP',
        severity: 'error',
        message: `Ideal voltage source "${component.id}" is shorted directly across ${pPos}`,
        componentId: component.id,
        netId: pPos,
      });
      continue;
    }

    const visited = new Map<NetId, number>([[pNeg, 0]]);
    const q: NetId[] = [pNeg];
    let loopFound = false;
    while (q.length > 0 && !loopFound) {
      const curr = q.shift()!;
      const baseV = visited.get(curr)!;
      for (const edge of adj.get(curr) ?? []) {
        const nextV = baseV + edge.emf;
        if (!visited.has(edge.to)) {
          visited.set(edge.to, nextV);
          q.push(edge.to);
        }
        if (edge.to === pPos) {
          const existingDelta = visited.get(pPos)!;
          diagnostics.push({
            code: 'IDEAL_VOLTAGE_LOOP',
            severity: 'error',
            message: `Ideal voltage-source loop detected involving "${component.id}" (delta=${(component.voltageV - existingDelta).toFixed(3)} V)`,
            componentId: component.id,
          });
          loopFound = true;
          break;
        }
      }
    }

    if (!loopFound) {
      addEdge(pNeg, pPos, component.voltageV, component.id);
    }
  }

  return diagnostics;
}

interface InternalNodeSpec {
  netId: NetId;
  seriesResistanceOhms: number;
  outerPinNet: NetId;
  compId: string;
}

function validateComponents(
  netlist: CompiledNetlist,
  linearOnly: boolean,
): CircuitDiagnostic[] {
  const diags: CircuitDiagnostic[] = [];
  for (const { component } of netlist.components) {
    switch (component.kind) {
      case 'resistor':
        if (!Number.isFinite(component.resistanceOhms) || component.resistanceOhms <= 0) {
          diags.push({
            code: 'SHORTED_COMPONENT',
            severity: 'error',
            message: `Resistor "${component.id}" requires finite positive resistance (got ${component.resistanceOhms})`,
            componentId: component.id,
          });
        }
        break;
      case 'capacitor':
        if (!Number.isFinite(component.capacitanceF) || component.capacitanceF <= 0) {
          diags.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Capacitor "${component.id}" requires finite positive capacitance`,
            componentId: component.id,
          });
        }
        break;
      case 'inductor':
        if (!Number.isFinite(component.inductanceH) || component.inductanceH <= 0) {
          diags.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Inductor "${component.id}" requires finite positive inductance`,
            componentId: component.id,
          });
        }
        break;
      case 'dc_voltage_source':
        if (!Number.isFinite(component.voltageV)) {
          diags.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Voltage source "${component.id}" voltage must be finite`,
            componentId: component.id,
          });
        }
        break;
      case 'dc_current_source':
        if (!Number.isFinite(component.currentA)) {
          diags.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Current source "${component.id}" current must be finite`,
            componentId: component.id,
          });
        }
        break;
      case 'photodiode':
        if (
          component.shuntResistanceOhms !== undefined &&
          (!Number.isFinite(component.shuntResistanceOhms) || component.shuntResistanceOhms <= 0)
        ) {
          diags.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Photodiode "${component.id}" shuntResistanceOhms must be > 0`,
            componentId: component.id,
          });
        }
        if (linearOnly) {
          diags.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Nonlinear device "${component.id}" (${component.kind}) requires solveNonlinearDC()`,
            componentId: component.id,
          });
        }
        break;
      case 'diode':
      case 'zener':
      case 'bjt_npn':
      case 'mosfet_n':
        if (linearOnly) {
          diags.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Nonlinear device "${component.id}" (${component.kind}) requires solveNonlinearDC()`,
            componentId: component.id,
          });
        }
        break;
      case 'dmm':
      case 'switch':
        break;
    }
  }
  return diags;
}

/**
 * Unified DC + Nonlinear + Transient-step solver engine used by both `solveDC` and `solveNonlinearDC`.
 */
export function runCircuitSolver(
  netlist: CompiledNetlist,
  options: NonlinearSolveOptions = {},
): NonlinearDCSolution {
  const maxIterations = options.maxIterations ?? 100;
  const vTol = options.vTol ?? 1e-6;
  const iTol = options.iTol ?? 1e-9;
  const linearOnly = options.linearOnly ?? false;
  const baseDiagnostics = [...netlist.diagnostics];

  const nodeVoltages: Record<NetId, number> = {};
  for (const net of netlist.nets) {
    nodeVoltages[net] = options.initialVoltages?.[net] ?? 0;
  }

  const fail = (
    diagnostics: CircuitDiagnostic[],
    islands: GalvanicIsland[] = [],
    nrIterations = 0,
  ): NonlinearDCSolution => ({
    converged: false,
    nodeVoltages,
    branchCurrents: {},
    branchPowers: {},
    supplyStates: {},
    dmmReadings: {},
    islands,
    kclMaxResidualA: 0,
    tellegenPowerErrorW: 0,
    diagnostics,
    nrIterations,
    deviceStates: {},
  });

  if (netlist.components.length === 0) {
    return fail(baseDiagnostics);
  }

  const paramErrors = validateComponents(netlist, linearOnly);
  if (paramErrors.length > 0) {
    return fail([...baseDiagnostics, ...paramErrors]);
  }

  const internalNodes: InternalNodeSpec[] = [];
  const compInternalNet = new Map<string, NetId>();
  let intSeq = 1;
  for (const { component, nets } of netlist.components) {
    if (component.kind === 'zener') {
      const rz = component.zenerResistanceOhms ?? 5.0;
      if (rz > 0) {
        const intNet = `__INT_Z_${intSeq++}`;
        internalNodes.push({
          netId: intNet,
          seriesResistanceOhms: rz,
          outerPinNet: nets[1],
          compId: component.id,
        });
        compInternalNet.set(component.id, intNet);
        nodeVoltages[intNet] = options.initialVoltages?.[intNet] ?? nodeVoltages[nets[1]] ?? 0;
      }
    } else if (
      (component.kind === 'diode' || component.kind === 'photodiode') &&
      (component.seriesResistanceOhms ?? 0) > 0
    ) {
      const rs = component.seriesResistanceOhms!;
      const intNet = `__INT_D_${intSeq++}`;
      internalNodes.push({
        netId: intNet,
        seriesResistanceOhms: rs,
        outerPinNet: nets[0],
        compId: component.id,
      });
      compInternalNet.set(component.id, intNet);
      nodeVoltages[intNet] = options.initialVoltages?.[intNet] ?? nodeVoltages[nets[0]] ?? 0;
    }
  }

  const allNets = [...netlist.nets, ...internalNodes.map((n) => n.netId)];
  const ccModeSources = new Map<string, number>();
  const ccExitedOnce = new Set<string>();
  const ccLatched = new Set<string>();
  const blownSources = new Set<string>();
  const blownDmms = new Set<string>();

  for (const { component } of netlist.components) {
    if (component.kind === 'dc_voltage_source' && component.fuseBlown) blownSources.add(component.id);
    if (component.kind === 'dmm' && component.fuseBlown) blownDmms.add(component.id);
  }

  const reactiveActive = (options.reactiveCompanions ?? []).length > 0;
  let finalIslands: GalvanicIsland[] = [];
  let totalNrIters = 0;

  for (let outerPass = 0; outerPass < 12; outerPass++) {
    const inactiveIds = new Set<string>([...blownSources, ...blownDmms]);
    const activeForIslands: CompiledComponent[] = [
      ...netlist.components,
      ...internalNodes.map((inNode) => ({
        component: {
          id: `__RINT_${inNode.compId}`,
          kind: 'resistor' as const,
          pins: [inNode.outerPinNet, inNode.netId] as [string, string],
          resistanceOhms: inNode.seriesResistanceOhms,
        },
        nets: [inNode.outerPinNet, inNode.netId],
      })),
      ...(options.reactiveCompanions ?? []).map((rc) => ({
        component: {
          id: `__RC_${rc.componentId}`,
          kind: 'resistor' as const,
          pins: rc.nets as [string, string],
          resistanceOhms: 1 / Math.max(DEVICE_GMIN, rc.gEq),
        },
        nets: rc.nets,
      })),
    ];

    finalIslands = discoverGalvanicIslands({ ...netlist, nets: allNets }, inactiveIds, activeForIslands);

    const loopDiags = detectIdealVoltageLoops(
      netlist.components,
      new Set(ccModeSources.keys()),
      blownSources,
    );
    if (loopDiags.length > 0) {
      let mitigated = false;
      for (const { component, nets } of netlist.components) {
        if (component.kind !== 'dc_voltage_source' || blownSources.has(component.id)) continue;
        const inLoop = nets[0] === nets[1] || loopDiags.some((d) => d.componentId === component.id);
        if (inLoop) {
          if (component.currentLimitA !== undefined && !ccModeSources.has(component.id)) {
            ccModeSources.set(component.id, Math.sign(component.voltageV || 1) * component.currentLimitA);
            mitigated = true;
            break;
          } else if (component.fuseLimitA !== undefined) {
            blownSources.add(component.id);
            mitigated = true;
            break;
          }
        }
      }
      if (mitigated) continue;
      return fail([...baseDiagnostics, ...loopDiags], finalIslands, totalNrIters);
    }

    const refNets = new Set(finalIslands.map((isl) => isl.referenceNet));
    const netToIdx = new Map<NetId, number>();
    let nUnknownNodes = 0;
    for (const net of allNets) {
      if (refNets.has(net)) netToIdx.set(net, -1);
      else netToIdx.set(net, nUnknownNodes++);
    }

    const activeVSources: Array<{ comp: DCVoltageSourceComponent; nets: NetId[]; auxIdx: number }> = [];
    for (const { component, nets } of netlist.components) {
      if (component.kind !== 'dc_voltage_source') continue;
      if (blownSources.has(component.id) || ccModeSources.has(component.id)) continue;
      activeVSources.push({
        comp: component,
        nets,
        auxIdx: nUnknownNodes + activeVSources.length,
      });
    }

    const runNrAtScale = (
      scale: number,
      guessVoltages: Record<NetId, number>,
      itersLimit: number,
    ): { ok: boolean; iters: number; lastSolution: Float64Array; voltages: Record<NetId, number> } => {
      const vState: Record<NetId, number> = { ...guessVoltages };
      for (const ref of refNets) vState[ref] = 0;

      const prevJunctionV = new Map<string, number>();
      let lastSol: Float64Array<ArrayBufferLike> = new Float64Array(nUnknownNodes + activeVSources.length);
      const hasMosfet = netlist.components.some((c) => c.component.kind === 'mosfet_n');

      for (let iter = 1; iter <= itersLimit; iter++) {
        const sys = new DenseMatrixSystem(nUnknownNodes + activeVSources.length);

        for (const net of allNets) {
          const idx = netToIdx.get(net)!;
          if (idx >= 0) sys.add(idx, idx, DEVICE_GMIN);
        }

        for (const inSpec of internalNodes) {
          sys.stampConductance(
            netToIdx.get(inSpec.outerPinNet)!,
            netToIdx.get(inSpec.netId)!,
            1 / inSpec.seriesResistanceOhms,
          );
        }

        for (const rc of options.reactiveCompanions ?? []) {
          const a = netToIdx.get(rc.nets[0])!;
          const b = netToIdx.get(rc.nets[1])!;
          sys.stampConductance(a, b, rc.gEq);
          sys.stampCurrentSource(a, b, rc.iEq);
        }

        const deviceResiduals: Array<{ checkCurrentFn: (vNext: Record<NetId, number>) => number }> = [];

        for (const { component, nets } of netlist.components) {
          if (inactiveIds.has(component.id)) continue;

          switch (component.kind) {
            case 'resistor':
              sys.stampConductance(netToIdx.get(nets[0])!, netToIdx.get(nets[1])!, 1 / component.resistanceOhms);
              break;
            case 'inductor':
              if (!reactiveActive) {
                sys.stampConductance(
                  netToIdx.get(nets[0])!,
                  netToIdx.get(nets[1])!,
                  1 / INDUCTOR_DC_RESISTANCE_OHMS,
                );
              }
              break;
            case 'dc_current_source':
              sys.stampCurrentSource(netToIdx.get(nets[0])!, netToIdx.get(nets[1])!, component.currentA * scale);
              break;
            case 'dc_voltage_source': {
              const cc = ccModeSources.get(component.id);
              if (cc !== undefined) {
                sys.stampCurrentSource(netToIdx.get(nets[1])!, netToIdx.get(nets[0])!, cc * scale);
              } else {
                const vEntry = activeVSources.find((v) => v.comp.id === component.id)!;
                sys.stampVoltageSource(
                  netToIdx.get(nets[0])!,
                  netToIdx.get(nets[1])!,
                  vEntry.auxIdx,
                  component.voltageV * scale,
                  component.internalResistanceOhms ?? 0,
                );
              }
              break;
            }
            case 'dmm': {
              if (component.mode === 'OFF') break;
              if (component.mode === 'OHMS' || component.mode === 'DIODE') {
                sys.stampCurrentSource(
                  netToIdx.get(nets[1])!,
                  netToIdx.get(nets[0])!,
                  DMM_IMPEDANCES.OHMMETER_TEST_CURRENT_A,
                );
                sys.stampConductance(
                  netToIdx.get(nets[0])!,
                  netToIdx.get(nets[1])!,
                  1 / DMM_IMPEDANCES.VOLTMETER_OHMS,
                );
                break;
              }
              const shunt = getDmmShuntResistance(component.mode);
              if (shunt !== null) {
                sys.stampConductance(netToIdx.get(nets[0])!, netToIdx.get(nets[1])!, 1 / shunt);
              }
              break;
            }
            case 'diode': {
              const aNet = compInternalNet.get(component.id) ?? nets[0];
              const cNet = nets[1];
              const vdRaw = vState[aNet] - vState[cNet];
              const vOld = prevJunctionV.get(component.id) ?? vdRaw;
              const nVt = (component.idealityN ?? 1.5) * THERMAL_VOLTAGE_V;
              const isat = component.saturationCurrentA ?? 1e-12;
              const vCrit = nVt * Math.log(nVt / (Math.SQRT2 * isat));
              const vd = iter === 1 ? vdRaw : limitJunctionVoltage(vdRaw, vOld, nVt, vCrit);
              prevJunctionV.set(component.id, vd);

              const cmp = evaluateDiode(component, vd);
              const aIdx = netToIdx.get(aNet)!;
              const cIdx = netToIdx.get(cNet)!;
              sys.stampConductance(aIdx, cIdx, cmp.conductanceS);
              sys.stampCurrentSource(aIdx, cIdx, cmp.iEqA);
              deviceResiduals.push({
                checkCurrentFn: (vn) => Math.abs(evaluateDiode(component, vn[aNet] - vn[cNet]).currentA - cmp.currentA),
              });
              break;
            }
            case 'zener': {
              const aNet = nets[0];
              const cNet = compInternalNet.get(component.id) ?? nets[1];
              const vdRaw = vState[aNet] - vState[cNet];
              const vOld = prevJunctionV.get(component.id) ?? vdRaw;
              const nVt = (component.idealityN ?? 1.5) * THERMAL_VOLTAGE_V;
              const isat = component.saturationCurrentA ?? 1e-12;
              const vCrit = nVt * Math.log(nVt / (Math.SQRT2 * isat));
              const vd = iter === 1 ? vdRaw : limitZenerVoltage(vdRaw, vOld, nVt, vCrit, component.zenerVoltageV);
              prevJunctionV.set(component.id, vd);

              const cmp = evaluateZenerJunction(component, vd);
              const aIdx = netToIdx.get(aNet)!;
              const cIdx = netToIdx.get(cNet)!;
              sys.stampConductance(aIdx, cIdx, cmp.conductanceS);
              sys.stampCurrentSource(aIdx, cIdx, cmp.iEqA);
              deviceResiduals.push({
                checkCurrentFn: (vn) =>
                  Math.abs(evaluateZenerJunction(component, vn[aNet] - vn[cNet]).currentA - cmp.currentA),
              });
              break;
            }
            case 'photodiode': {
              const aNet = compInternalNet.get(component.id) ?? nets[0];
              const cNet = nets[1];
              const vdRaw = vState[aNet] - vState[cNet];
              const vOld = prevJunctionV.get(component.id) ?? vdRaw;
              const nVt = (component.idealityN ?? 1.4) * THERMAL_VOLTAGE_V;
              const isat = component.saturationCurrentA ?? 5e-9;
              const vCrit = nVt * Math.log(nVt / (Math.SQRT2 * isat));
              const vd = iter === 1 ? vdRaw : limitJunctionVoltage(vdRaw, vOld, nVt, vCrit);
              prevJunctionV.set(component.id, vd);

              const cmp = evaluatePhotodiode(component, vd);
              const aIdx = netToIdx.get(aNet)!;
              const cIdx = netToIdx.get(cNet)!;
              sys.stampConductance(aIdx, cIdx, cmp.conductanceS);
              sys.stampCurrentSource(aIdx, cIdx, cmp.iEqA);
              deviceResiduals.push({
                checkCurrentFn: (vn) =>
                  Math.abs(evaluatePhotodiode(component, vn[aNet] - vn[cNet]).currentA - cmp.currentA),
              });
              break;
            }
            case 'bjt_npn': {
              const [cNet, bNet, eNet] = nets;
              const cIdx = netToIdx.get(cNet)!;
              const bIdx = netToIdx.get(bNet)!;
              const eIdx = netToIdx.get(eNet)!;

              const vbeRaw = vState[bNet] - vState[eNet];
              const vbcRaw = vState[bNet] - vState[cNet];
              const isat = component.saturationCurrentA ?? 1e-14;
              const vCrit = THERMAL_VOLTAGE_V * Math.log(THERMAL_VOLTAGE_V / (Math.SQRT2 * isat));

              const vbeOld = prevJunctionV.get(`${component.id}:be`) ?? vbeRaw;
              const vbcOld = prevJunctionV.get(`${component.id}:bc`) ?? vbcRaw;
              const vbe = iter === 1 ? vbeRaw : limitJunctionVoltage(vbeRaw, vbeOld, THERMAL_VOLTAGE_V, vCrit);
              const vbc = iter === 1 ? vbcRaw : limitJunctionVoltage(vbcRaw, vbcOld, THERMAL_VOLTAGE_V, vCrit);
              prevJunctionV.set(`${component.id}:be`, vbe);
              prevJunctionV.set(`${component.id}:bc`, vbc);

              const bjt = evaluateNpnBjt(component, vbe, vbc);
              const dIcDb = bjt.gM - bjt.gO - bjt.gBc;
              const dIcDc = bjt.gO + bjt.gBc;
              const dIcDe = -bjt.gM;

              const dIbDb = bjt.gBe + bjt.gBc;
              const dIbDc = -bjt.gBc;
              const dIbDe = -bjt.gBe;

              const dIeDb = bjt.gM + bjt.gBe - bjt.gO;
              const dIeDc = bjt.gO;
              const dIeDe = -bjt.gM - bjt.gBe;

              if (cIdx >= 0) {
                sys.add(cIdx, bIdx, dIcDb);
                sys.add(cIdx, cIdx, dIcDc);
                sys.add(cIdx, eIdx, dIcDe);
                sys.addRhs(cIdx, -bjt.iEqC);
              }
              if (bIdx >= 0) {
                sys.add(bIdx, bIdx, dIbDb);
                sys.add(bIdx, cIdx, dIbDc);
                sys.add(bIdx, eIdx, dIbDe);
                sys.addRhs(bIdx, -bjt.iEqB);
              }
              if (eIdx >= 0) {
                sys.add(eIdx, bIdx, -dIeDb);
                sys.add(eIdx, cIdx, -dIeDc);
                sys.add(eIdx, eIdx, -dIeDe);
                sys.addRhs(eIdx, bjt.iEqE);
              }

              deviceResiduals.push({
                checkCurrentFn: (vn) => {
                  const nxt = evaluateNpnBjt(component, vn[bNet] - vn[eNet], vn[bNet] - vn[cNet]);
                  return Math.max(Math.abs(nxt.iC - bjt.iC), Math.abs(nxt.iB - bjt.iB));
                },
              });
              break;
            }
            case 'mosfet_n': {
              const [dNet, gNet, sNet] = nets;
              const dIdx = netToIdx.get(dNet)!;
              const gIdx = netToIdx.get(gNet)!;
              const sIdx = netToIdx.get(sNet)!;

              const vgs = vState[gNet] - vState[sNet];
              const vds = vState[dNet] - vState[sNet];
              const fet = evaluateNmos(component, vgs, vds);
              if (dIdx >= 0) {
                sys.add(dIdx, dIdx, fet.gDs);
                sys.add(dIdx, gIdx, fet.gM);
                sys.add(dIdx, sIdx, -(fet.gM + fet.gDs));
                sys.addRhs(dIdx, -fet.iEqD);
              }
              if (sIdx >= 0) {
                sys.add(sIdx, dIdx, -fet.gDs);
                sys.add(sIdx, gIdx, -fet.gM);
                sys.add(sIdx, sIdx, fet.gM + fet.gDs);
                sys.addRhs(sIdx, fet.iEqD);
              }
              deviceResiduals.push({
                checkCurrentFn: (vn) =>
                  Math.abs(evaluateNmos(component, vn[gNet] - vn[sNet], vn[dNet] - vn[sNet]).iD - fet.iD),
              });
              break;
            }
            case 'capacitor':
            case 'switch':
              break;
          }
        }

        const solved = sys.solve();
        if (!solved.ok) {
          return { ok: false, iters: iter, lastSolution: lastSol, voltages: vState };
        }
        lastSol = solved.solution;

        const vNext: Record<NetId, number> = { ...vState };
        let maxDv = 0;
        for (const net of allNets) {
          const idx = netToIdx.get(net)!;
          const val = idx >= 0 ? solved.solution[idx] : 0;
          const dv = Math.abs(val - vState[net]);
          if (dv > maxDv) maxDv = dv;
          vNext[net] = val;
        }

        if (hasMosfet && iter > 1 && maxDv > 1.5) {
          const alpha = 1.5 / maxDv;
          for (const net of allNets) {
            vNext[net] = vState[net] + alpha * (vNext[net] - vState[net]);
          }
          maxDv = 1.5;
        }

        let maxDi = 0;
        for (const dr of deviceResiduals) {
          const di = dr.checkCurrentFn(vNext);
          if (di > maxDi) maxDi = di;
        }

        for (const net of allNets) vState[net] = vNext[net];

        if (deviceResiduals.length === 0 && maxDv < vTol) {
          return { ok: true, iters: iter, lastSolution: lastSol, voltages: vState };
        }
        if (iter > 1 && maxDv < vTol && maxDi < iTol) {
          return { ok: true, iters: iter, lastSolution: lastSol, voltages: vState };
        }
      }

      return { ok: false, iters: itersLimit, lastSolution: lastSol, voltages: vState };
    };

    const targetScale = options.sourceScale ?? 1.0;
    let nrOut = runNrAtScale(targetScale, nodeVoltages, maxIterations);
    totalNrIters += nrOut.iters;

    if (!nrOut.ok) {
      let warmV: Record<NetId, number> = { ...nodeVoltages };
      for (const n of allNets) warmV[n] = 0;
      let stepOk = true;
      for (const frac of [0.05, 0.15, 0.35, 0.6, 0.85, 1.0]) {
        const res = runNrAtScale(targetScale * frac, warmV, maxIterations);
        totalNrIters += res.iters;
        if (!res.ok) {
          stepOk = false;
          break;
        }
        warmV = res.voltages;
        nrOut = res;
      }
      if (!stepOk) {
        return fail(
          [
            ...baseDiagnostics,
            {
              code: 'NR_CONVERGENCE_WARNING',
              severity: 'error',
              message: `Newton-Raphson nonlinear solver failed to converge after ${totalNrIters} iterations`,
            },
          ],
          finalIslands,
          totalNrIters,
        );
      }
    }

    for (const net of allNets) nodeVoltages[net] = nrOut.voltages[net];

    let stateChanged = false;
    for (const { component, nets } of netlist.components) {
      if (component.kind !== 'dc_voltage_source' || blownSources.has(component.id)) continue;
      const vTerm = nodeVoltages[nets[0]] - nodeVoltages[nets[1]];
      let iOut = 0;
      const vEntry = activeVSources.find((v) => v.comp.id === component.id);
      if (vEntry) iOut = -nrOut.lastSolution[vEntry.auxIdx];
      else if (ccModeSources.has(component.id)) iOut = ccModeSources.get(component.id)! * targetScale;

      if (component.fuseLimitA !== undefined && Math.abs(iOut) > component.fuseLimitA) {
        blownSources.add(component.id);
        ccModeSources.delete(component.id);
        stateChanged = true;
        continue;
      }
      if (component.currentLimitA !== undefined) {
        const iLim = component.currentLimitA;
        if (vEntry && Math.abs(iOut) > iLim + 1e-6) {
          if (ccExitedOnce.has(component.id)) ccLatched.add(component.id);
          ccModeSources.set(component.id, Math.sign(iOut) * iLim);
          stateChanged = true;
          continue;
        }
        if (ccModeSources.has(component.id) && !ccLatched.has(component.id)) {
          const ccCur = ccModeSources.get(component.id)!;
          const signSet = Math.sign(component.voltageV || 1);
          // Only release CC -> CV when load rises gently in the delivering quadrant (prevents external-source oscillation!)
          if (Math.sign(ccCur) === signSet && vTerm * signSet > Math.abs(component.voltageV * targetScale) + 1e-3) {
            ccModeSources.delete(component.id);
            ccExitedOnce.add(component.id);
            stateChanged = true;
            continue;
          }
        }
      }
    }

    for (const { component, nets } of netlist.components) {
      if (component.kind !== 'dmm' || blownDmms.has(component.id)) continue;
      const shunt = getDmmShuntResistance(component.mode);
      const fuseLimit = dmmFuseThreshold(component.mode);
      if (shunt !== null && fuseLimit !== null) {
        const iDmm = (nodeVoltages[nets[0]] - nodeVoltages[nets[1]]) / shunt;
        if (Math.abs(iDmm) > fuseLimit) {
          blownDmms.add(component.id);
          stateChanged = true;
        }
      }
    }

    if (stateChanged) continue;

    // Identify which islands contain at least one active powered source
    const poweredNets = new Set<NetId>();
    for (const { component, nets } of netlist.components) {
      if (inactiveIds.has(component.id)) continue;
      if (component.kind === 'dc_voltage_source' && Math.abs(component.voltageV * targetScale) > 0) {
        poweredNets.add(nets[0]);
        poweredNets.add(nets[1]);
      } else if (component.kind === 'dc_current_source' && Math.abs(component.currentA * targetScale) > 0) {
        poweredNets.add(nets[0]);
        poweredNets.add(nets[1]);
      }
    }
    const poweredIslands = new Set<string>();
    for (const isl of finalIslands) {
      if (isl.nets.some((n) => poweredNets.has(n))) poweredIslands.add(isl.id);
    }
    const netToIslandId = new Map<NetId, string>();
    for (const isl of finalIslands) {
      for (const n of isl.nets) netToIslandId.set(n, isl.id);
    }

    const branchCurrents: Record<string, number> = {};
    const branchPowers: Record<string, number> = {};
    const supplyStates: Record<string, SupplyState> = {};
    const dmmReadings: Record<string, DmmReading> = {};
    const deviceStates: Record<string, NonlinearDeviceState> = {};
    const extraDiagnostics: CircuitDiagnostic[] = [];

    const kclNetBalance = new Map<NetId, number>();
    for (const net of allNets) kclNetBalance.set(net, 0);
    const addKcl = (net: NetId, currentLeavingNetA: number) => {
      kclNetBalance.set(net, (kclNetBalance.get(net) ?? 0) + currentLeavingNetA);
    };

    let totalBranchPowerW = 0;

    for (const net of allNets) {
      if (!refNets.has(net)) {
        const iBleed = DEVICE_GMIN * nodeVoltages[net];
        addKcl(net, iBleed);
        totalBranchPowerW += iBleed * nodeVoltages[net];
      }
    }

    for (const inSpec of internalNodes) {
      const dv = nodeVoltages[inSpec.outerPinNet] - nodeVoltages[inSpec.netId];
      const i = dv / inSpec.seriesResistanceOhms;
      totalBranchPowerW += dv * i;
      addKcl(inSpec.outerPinNet, i);
      addKcl(inSpec.netId, -i);
    }

    for (const rc of options.reactiveCompanions ?? []) {
      const dv = nodeVoltages[rc.nets[0]] - nodeVoltages[rc.nets[1]];
      const i = rc.gEq * dv + rc.iEq;
      branchCurrents[rc.componentId] = i;
      branchPowers[rc.componentId] = dv * i;
      totalBranchPowerW += dv * i;
      addKcl(rc.nets[0], i);
      addKcl(rc.nets[1], -i);
    }

    for (const { component, nets } of netlist.components) {
      const v0 = nodeVoltages[nets[0]] ?? 0;
      const v1 = nodeVoltages[nets[1]] ?? 0;
      const dv = v0 - v1;

      switch (component.kind) {
        case 'resistor': {
          const i = dv / component.resistanceOhms;
          const p = dv * i;
          branchCurrents[component.id] = i;
          branchPowers[component.id] = p;
          totalBranchPowerW += p;
          addKcl(nets[0], i);
          addKcl(nets[1], -i);
          break;
        }
        case 'inductor': {
          if (!reactiveActive) {
            const i = dv / INDUCTOR_DC_RESISTANCE_OHMS;
            const p = dv * i;
            branchCurrents[component.id] = i;
            branchPowers[component.id] = p;
            totalBranchPowerW += p;
            addKcl(nets[0], i);
            addKcl(nets[1], -i);
          }
          break;
        }
        case 'dc_current_source': {
          const i = component.currentA * targetScale;
          const p = dv * i;
          branchCurrents[component.id] = i;
          branchPowers[component.id] = p;
          totalBranchPowerW += p;
          addKcl(nets[0], i);
          addKcl(nets[1], -i);
          break;
        }
        case 'dc_voltage_source': {
          const isBlown = blownSources.has(component.id);
          let iOut = 0;
          let mode: SupplyOperatingMode = 'CV';
          if (isBlown) {
            mode = 'FUSE_BLOWN';
            extraDiagnostics.push({
              code: 'FUSE_BLOWN',
              severity: 'error',
              message: `Power supply "${component.id}" fuse blown due to overcurrent`,
              componentId: component.id,
            });
          } else if (ccModeSources.has(component.id)) {
            mode = 'CC';
            iOut = ccModeSources.get(component.id)! * targetScale;
            extraDiagnostics.push({
              code: 'CURRENT_LIMIT_CC',
              severity: 'warning',
              message: `Supply "${component.id}" entered Constant-Current (CC) limit at ${Math.abs(iOut).toFixed(3)} A (terminal ${dv.toFixed(3)} V)`,
              componentId: component.id,
            });
          } else {
            const vEntry = activeVSources.find((v) => v.comp.id === component.id)!;
            iOut = -nrOut.lastSolution[vEntry.auxIdx];
          }
          const p = -(dv * iOut);
          branchCurrents[component.id] = iOut;
          branchPowers[component.id] = p;
          totalBranchPowerW += p;
          if (!isBlown) {
            addKcl(nets[0], -iOut);
            addKcl(nets[1], iOut);
          }
          supplyStates[component.id] = {
            componentId: component.id,
            channelId: component.channelId,
            mode,
            setVoltageV: component.voltageV * targetScale,
            terminalVoltageV: isBlown ? 0 : dv,
            outputCurrentA: iOut,
            currentLimitA: component.currentLimitA,
            fuseBlown: isBlown,
          };
          break;
        }
        case 'dmm': {
          const blown = blownDmms.has(component.id);
          const islandId = netToIslandId.get(nets[0]);
          const islandPowered = islandId !== undefined && poweredIslands.has(islandId);
          const reading = computeDmmReading(component, dv, blown, islandPowered);
          dmmReadings[component.id] = reading;
          if (blown) {
            branchCurrents[component.id] = 0;
            branchPowers[component.id] = 0;
            extraDiagnostics.push({
              code: 'FUSE_BLOWN',
              severity: 'error',
              message: `DMM "${component.id}" (${component.mode}) internal fuse blown due to overcurrent!`,
              componentId: component.id,
            });
          } else if (component.mode === 'OHMS' || component.mode === 'DIODE') {
            const iProbe = -DMM_IMPEDANCES.OHMMETER_TEST_CURRENT_A + dv / DMM_IMPEDANCES.VOLTMETER_OHMS;
            branchCurrents[component.id] = iProbe;
            branchPowers[component.id] = dv * iProbe;
            totalBranchPowerW += dv * iProbe;
            addKcl(nets[0], iProbe);
            addKcl(nets[1], -iProbe);
            if (reading.overloadWarning) {
              extraDiagnostics.push({
                code: 'DMM_OVERLOAD_RISK',
                severity: 'warning',
                message: `DMM "${component.id}" in ${component.mode} mode detected external live voltage (${dv.toFixed(2)} V)`,
                componentId: component.id,
              });
            }
          } else {
            const shunt = getDmmShuntResistance(component.mode);
            const i = shunt !== null ? dv / shunt : 0;
            branchCurrents[component.id] = i;
            branchPowers[component.id] = dv * i;
            totalBranchPowerW += dv * i;
            if (shunt !== null) {
              addKcl(nets[0], i);
              addKcl(nets[1], -i);
            }
          }
          break;
        }
        case 'diode': {
          const aNet = compInternalNet.get(component.id) ?? nets[0];
          const cNet = nets[1];
          const vdInt = nodeVoltages[aNet] - nodeVoltages[cNet];
          const cmp = evaluateDiode(component, vdInt);
          branchCurrents[component.id] = cmp.currentA;
          branchPowers[component.id] = vdInt * cmp.currentA;
          totalBranchPowerW += vdInt * cmp.currentA;
          addKcl(aNet, cmp.currentA);
          addKcl(cNet, -cmp.currentA);
          deviceStates[component.id] = {
            componentId: component.id,
            kind: 'diode',
            region: cmp.region,
            voltages: { Vd: dv },
            currents: { Id: cmp.currentA },
          };
          break;
        }
        case 'zener': {
          const aNet = nets[0];
          const cNet = compInternalNet.get(component.id) ?? nets[1];
          const vdInt = nodeVoltages[aNet] - nodeVoltages[cNet];
          const cmp = evaluateZenerJunction(component, vdInt);
          branchCurrents[component.id] = cmp.currentA;
          branchPowers[component.id] = vdInt * cmp.currentA;
          totalBranchPowerW += vdInt * cmp.currentA;
          addKcl(aNet, cmp.currentA);
          addKcl(cNet, -cmp.currentA);
          deviceStates[component.id] = {
            componentId: component.id,
            kind: 'zener',
            region: cmp.region,
            voltages: { Vd: dv, VzReverse: -dv },
            currents: { Id: cmp.currentA, IzReverse: -cmp.currentA },
          };
          break;
        }
        case 'photodiode': {
          const aNet = compInternalNet.get(component.id) ?? nets[0];
          const cNet = nets[1];
          const vdInt = nodeVoltages[aNet] - nodeVoltages[cNet];
          const cmp = evaluatePhotodiode(component, vdInt);
          branchCurrents[component.id] = cmp.currentA;
          branchPowers[component.id] = vdInt * cmp.currentA;
          totalBranchPowerW += vdInt * cmp.currentA;
          addKcl(aNet, cmp.currentA);
          addKcl(cNet, -cmp.currentA);
          deviceStates[component.id] = {
            componentId: component.id,
            kind: 'photodiode',
            region: cmp.region,
            voltages: { Vd: dv, Vreverse: -dv },
            currents: { Id: cmp.currentA, IreverseUA: -cmp.currentA * 1e6 },
          };
          break;
        }
        case 'bjt_npn': {
          const [cNet, bNet, eNet] = nets;
          const vbe = nodeVoltages[bNet] - nodeVoltages[eNet];
          const vbc = nodeVoltages[bNet] - nodeVoltages[cNet];
          const vce = nodeVoltages[cNet] - nodeVoltages[eNet];
          const bjt = evaluateNpnBjt(component, vbe, vbc);
          branchCurrents[component.id] = bjt.iC;
          const p = nodeVoltages[cNet] * bjt.iC + nodeVoltages[bNet] * bjt.iB - nodeVoltages[eNet] * bjt.iE;
          branchPowers[component.id] = p;
          totalBranchPowerW += p;
          addKcl(cNet, bjt.iC);
          addKcl(bNet, bjt.iB);
          addKcl(eNet, -bjt.iE);
          deviceStates[component.id] = {
            componentId: component.id,
            kind: 'bjt_npn',
            region: bjt.region,
            voltages: { Vbe: vbe, Vbc: vbc, Vce: vce },
            currents: { Ic: bjt.iC, Ib: bjt.iB, Ie: bjt.iE },
          };
          break;
        }
        case 'mosfet_n': {
          const [dNet, gNet, sNet] = nets;
          const vgs = nodeVoltages[gNet] - nodeVoltages[sNet];
          const vds = nodeVoltages[dNet] - nodeVoltages[sNet];
          const fet = evaluateNmos(component, vgs, vds);
          branchCurrents[component.id] = fet.iD;
          const p = vds * fet.iD;
          branchPowers[component.id] = p;
          totalBranchPowerW += p;
          addKcl(dNet, fet.iD);
          addKcl(sNet, -fet.iD);
          deviceStates[component.id] = {
            componentId: component.id,
            kind: 'mosfet_n',
            region: fet.region,
            voltages: { Vgs: vgs, Vds: vds },
            currents: { Id: fet.iD },
          };
          break;
        }
        case 'capacitor':
        case 'switch':
          if (!reactiveActive) {
            branchCurrents[component.id] = 0;
            branchPowers[component.id] = 0;
          }
          break;
      }
    }

    let kclMaxResidualA = 0;
    for (const net of allNets) {
      if (refNets.has(net)) continue;
      const err = Math.abs(kclNetBalance.get(net) ?? 0);
      if (err > kclMaxResidualA) kclMaxResidualA = err;
    }

    return {
      converged: true,
      nodeVoltages,
      branchCurrents,
      branchPowers,
      supplyStates,
      dmmReadings,
      islands: finalIslands,
      kclMaxResidualA,
      tellegenPowerErrorW: Math.abs(totalBranchPowerW),
      diagnostics: [...baseDiagnostics, ...extraDiagnostics],
      nrIterations: totalNrIters,
      deviceStates,
    };
  }

  return fail(
    [
      ...baseDiagnostics,
      {
        code: 'NR_CONVERGENCE_WARNING',
        severity: 'error',
        message: 'Protection mode loop exceeded iteration limit',
      },
    ],
    finalIslands,
    totalNrIters,
  );
}
