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

export interface DCSolution {
  converged: boolean;
  nodeVoltages: Record<NetId, number>;
  /** Signed current leaving pin[0] and returning via pin[1] for 2-pin parts (or collector/base/emitter for 3-pin). */
  branchCurrents: Record<string, number>;
  /** Power absorbed (+) or delivered (-) per component in Watts. */
  branchPowers: Record<string, number>;
  supplyStates: Record<string, SupplyState>;
  dmmReadings: Record<string, DmmReading>;
  islands: GalvanicIsland[];
  kclMaxResidualA: number;
  tellegenPowerErrorW: number;
  diagnostics: CircuitDiagnostic[];
}

export const DMM_IMPEDANCES = {
  VOLTMETER_OHMS: 1e7, // 10 MOhm
  UA_SHUNT_OHMS: 100, // 100 Ohm shunt for uA range
  MA_SHUNT_OHMS: 1, // 1 Ohm shunt for mA range
  TEN_A_SHUNT_OHMS: 0.05, // 0.05 Ohm shunt for 10A range
  OHMMETER_TEST_CURRENT_A: 1e-3, // 1 mA excitation
  VOMA_FUSE_LIMIT_A: 0.4, // 400 mA fast fuse on VOmA jack
  TEN_A_FUSE_LIMIT_A: 10.0, // 10 A fuse on 10A jack
} as const;

const G_MIN_BLEED = 1e-12;
const INDUCTOR_DC_RESISTANCE_OHMS = 1e-4;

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

/**
 * Discovers isolated galvanic islands and chooses one deterministic 0V reference node per island
 * (preferring PHY8240D negative terminals or voltage source negative pins).
 */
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

    // Prefer negative rail of CH1, CH2, or any voltage source inside this island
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

/**
 * Checks if any subset of zero-impedance voltage sources forms a closed loop.
 */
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
    if (rint > 0) continue; // Series resistance breaks ideal loop singularity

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

    // BFS from pNeg to pPos along existing ideal voltage sources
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

/**
 * Solves a linear DC breadboard/abstract circuit via Modified Nodal Analysis.
 * Handles:
 * - Isolated galvanic islands (floating PHY 8240D channels need no artificial earth wire)
 * - Ideal & series-resistance DC sources
 * - Physitech PHY 8240D Constant-Current (CC) foldback & fuse trips
 * - DMM finite impedance & overload/fuse protection
 * - KCL residual & Tellegen power conservation auditing
 */
export function solveDC(netlist: CompiledNetlist): DCSolution {
  const baseDiagnostics = [...netlist.diagnostics];
  const nodeVoltages: Record<NetId, number> = {};
  const branchCurrents: Record<string, number> = {};
  const branchPowers: Record<string, number> = {};
  const supplyStates: Record<string, SupplyState> = {};
  const dmmReadings: Record<string, DmmReading> = {};

  for (const net of netlist.nets) nodeVoltages[net] = 0;

  if (netlist.components.length === 0) {
    return {
      converged: false,
      nodeVoltages,
      branchCurrents,
      branchPowers,
      supplyStates,
      dmmReadings,
      islands: [],
      kclMaxResidualA: 0,
      tellegenPowerErrorW: 0,
      diagnostics: baseDiagnostics,
    };
  }

  // Track stateful protections across iterative CC/fuse passes
  const ccModeSources = new Map<string, number>(); // compId -> clamped current (A)
  const blownSources = new Set<string>();
  const blownDmms = new Set<string>();
  for (const { component } of netlist.components) {
    if (component.kind === 'dc_voltage_source' && component.fuseBlown) {
      blownSources.add(component.id);
    }
    if (component.kind === 'dmm' && component.fuseBlown) {
      blownDmms.add(component.id);
    }
  }

  let finalIslands: GalvanicIsland[] = [];
  let extraDiagnostics: CircuitDiagnostic[] = [];

  for (let pass = 0; pass < 12; pass++) {
    extraDiagnostics = [];
    const inactiveIds = new Set<string>([...blownSources, ...blownDmms]);
    finalIslands = discoverGalvanicIslands(netlist, inactiveIds);

    // Check ideal voltage loops before matrix solve
    const loopDiags = detectIdealVoltageLoops(
      netlist.components,
      new Set(ccModeSources.keys()),
      blownSources,
    );
    if (loopDiags.length > 0) {
      // If any source in a dead short or ideal loop has currentLimitA or fuseLimitA, trip protection instead of failing!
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

      return {
        converged: false,
        nodeVoltages,
        branchCurrents,
        branchPowers,
        supplyStates,
        dmmReadings,
        islands: finalIslands,
        kclMaxResidualA: 0,
        tellegenPowerErrorW: 0,
        diagnostics: [...baseDiagnostics, ...loopDiags],
      };
    }

    // Build unknown vector: non-reference nodes + voltage-mode sources
    const refNets = new Set(finalIslands.map((isl) => isl.referenceNet));
    const netToIdx = new Map<NetId, number>();
    let nUnknownNodes = 0;
    for (const net of netlist.nets) {
      if (refNets.has(net)) {
        netToIdx.set(net, -1);
      } else {
        netToIdx.set(net, nUnknownNodes++);
      }
    }

    const activeVSources: Array<{ comp: DCVoltageSourceComponent; nets: NetId[]; auxIdx: number }> = [];
    for (const { component, nets } of netlist.components) {
      if (component.kind !== 'dc_voltage_source') continue;
      if (blownSources.has(component.id)) continue;
      if (ccModeSources.has(component.id)) continue;
      activeVSources.push({
        comp: component,
        nets,
        auxIdx: nUnknownNodes + activeVSources.length,
      });
    }

    const sys = new DenseMatrixSystem(nUnknownNodes + activeVSources.length);

    // Track tiny G_min bleeds ONLY on nodes that don't have strong resistive path?
    // Adding deterministic G_MIN_BLEED at every unknown node prevents singular matrix on floating current-source cutsets
    // while keeping KCL leakage < 1e-10 A at lab voltages!
    const bleedNetG = new Map<NetId, number>();
    for (const net of netlist.nets) {
      const idx = netToIdx.get(net)!;
      if (idx >= 0) {
        sys.add(idx, idx, G_MIN_BLEED);
        bleedNetG.set(net, G_MIN_BLEED);
      }
    }

    // Stamp components
    for (const { component, nets } of netlist.components) {
      if (inactiveIds.has(component.id)) continue;

      switch (component.kind) {
        case 'resistor': {
          const r = component.resistanceOhms;
          if (!(r > 0)) {
            extraDiagnostics.push({
              code: 'SHORTED_COMPONENT',
              severity: 'error',
              message: `Resistor "${component.id}" has non-positive resistance (${r} Ohm)`,
              componentId: component.id,
            });
            break;
          }
          sys.stampConductance(netToIdx.get(nets[0])!, netToIdx.get(nets[1])!, 1 / r);
          break;
        }
        case 'inductor': {
          sys.stampConductance(
            netToIdx.get(nets[0])!,
            netToIdx.get(nets[1])!,
            1 / INDUCTOR_DC_RESISTANCE_OHMS,
          );
          break;
        }
        case 'dc_current_source': {
          sys.stampCurrentSource(netToIdx.get(nets[0])!, netToIdx.get(nets[1])!, component.currentA);
          break;
        }
        case 'dc_voltage_source': {
          const ccCurrent = ccModeSources.get(component.id);
          if (ccCurrent !== undefined) {
            // In CC mode, supply pumps regulated ccCurrent OUT of pos (nets[0]) and back into neg (nets[1])
            // Equivalent to internal current source from neg -> pos = stampCurrentSource(neg, pos, ccCurrent)
            sys.stampCurrentSource(netToIdx.get(nets[1])!, netToIdx.get(nets[0])!, ccCurrent);
          } else {
            const vEntry = activeVSources.find((v) => v.comp.id === component.id)!;
            sys.stampVoltageSource(
              netToIdx.get(nets[0])!,
              netToIdx.get(nets[1])!,
              vEntry.auxIdx,
              component.voltageV,
              component.internalResistanceOhms ?? 0,
            );
          }
          break;
        }
        case 'dmm': {
          if (component.mode === 'OFF') break;
          if (component.mode === 'OHMS' || component.mode === 'DIODE') {
            // Inject small probe current from VOmA (nets[0]) -> external -> COM (nets[1])
            // i.e., leaves COM internally and pushes out VOmA = stampCurrentSource(COM, VOmA, I_test)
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
        case 'capacitor':
        case 'switch':
          break;
        case 'diode':
        case 'zener':
        case 'photodiode':
        case 'bjt_npn':
        case 'mosfet_n':
          extraDiagnostics.push({
            code: 'NR_CONVERGENCE_WARNING',
            severity: 'error',
            message: `Nonlinear device "${component.id}" (${component.kind}) requires solveNonlinearDC()`,
            componentId: component.id,
          });
          break;
      }
    }

    const linearRes = sys.solve();
    if (!linearRes.ok) {
      return {
        converged: false,
        nodeVoltages,
        branchCurrents,
        branchPowers,
        supplyStates,
        dmmReadings,
        islands: finalIslands,
        kclMaxResidualA: Number.NaN,
        tellegenPowerErrorW: Number.NaN,
        diagnostics: [
          ...baseDiagnostics,
          ...extraDiagnostics,
          {
            code: 'FLOATING_ISLAND',
            severity: 'error',
            message: linearRes.reason ?? 'Failed to solve circuit matrix',
          },
        ],
      };
    }

    // Extract node voltages
    for (const net of netlist.nets) {
      const idx = netToIdx.get(net)!;
      nodeVoltages[net] = idx >= 0 ? linearRes.solution[idx] : 0;
    }

    // Check supply current limits & fuses, and DMM fuses -> re-solve if any protection state transitions!
    let stateChanged = false;

    for (const { component, nets } of netlist.components) {
      if (component.kind !== 'dc_voltage_source' || blownSources.has(component.id)) continue;

      const vPos = nodeVoltages[nets[0]];
      const vNeg = nodeVoltages[nets[1]];
      const vTerm = vPos - vNeg;

      let iOut = 0;
      const vEntry = activeVSources.find((v) => v.comp.id === component.id);
      if (vEntry) {
        // In MNA stamp (+1 at posIdx, aux equation vPos - vNeg - Rint*j = V),
        // positive j enters posIdx! Wait: let's verify sign carefully!
        // Stamp: row posIdx gets +1 * j on LHS => KCL outgoing at posIdx += j => j enters posIdx?
        // Wait: KCL at posIdx: sum(conductance currents leaving posIdx) + j = 0 => j is current LEAVING posIdx into matrix,
        // Wait: check standard MNA:
        // Consider pos --[V_s]-- neg(0) and pos --[R]-- neg(0):
        // Row pos: (1/R)*v_pos + 1*j = 0  => j = -v_pos / R (negative of current leaving + into R!)
        // Aux row: v_pos = V_s => j = -V_s / R!
        // Therefore, current flowing OUT of positive terminal (+) into the circuit is `-j`!
        iOut = -linearRes.solution[vEntry.auxIdx];
      } else if (ccModeSources.has(component.id)) {
        iOut = ccModeSources.get(component.id)!;
      }

      if (component.fuseLimitA !== undefined && Math.abs(iOut) > component.fuseLimitA) {
        blownSources.add(component.id);
        ccModeSources.delete(component.id);
        stateChanged = true;
        continue;
      }

      if (component.currentLimitA !== undefined) {
        const iLim = component.currentLimitA;
        if (vEntry && Math.abs(iOut) > iLim + 1e-6) {
          ccModeSources.set(component.id, Math.sign(iOut) * iLim);
          stateChanged = true;
          continue;
        }
        // Check if CC mode drove terminal voltage beyond V_set (meaning load opened / relaxed -> return to CV)
        if (ccModeSources.has(component.id)) {
          const signSet = Math.sign(component.voltageV || 1);
          if (vTerm * signSet > Math.abs(component.voltageV) + 1e-4) {
            ccModeSources.delete(component.id);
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

    // Converged! Compute branch currents, powers, supply states, DMM readings, and conservation metrics
    const kclNetBalance = new Map<NetId, number>();
    for (const net of netlist.nets) kclNetBalance.set(net, 0);
    const addKcl = (net: NetId, currentLeavingNetA: number) => {
      kclNetBalance.set(net, (kclNetBalance.get(net) ?? 0) + currentLeavingNetA);
    };

    // Include tiny G_min bleed in KCL balance (grounded bleed leaves each unknown node)
    for (const [net, g] of bleedNetG.entries()) {
      addKcl(net, g * nodeVoltages[net]);
    }

    let totalBranchPowerW = 0;

    for (const { component, nets } of netlist.components) {
      const v0 = nodeVoltages[nets[0]] ?? 0;
      const v1 = nodeVoltages[nets[1]] ?? 0;
      const dv = v0 - v1;

      if (component.kind === 'resistor') {
        const i = dv / component.resistanceOhms;
        const p = dv * i;
        branchCurrents[component.id] = i;
        branchPowers[component.id] = p;
        totalBranchPowerW += p;
        addKcl(nets[0], i);
        addKcl(nets[1], -i);
      } else if (component.kind === 'inductor') {
        const i = dv / INDUCTOR_DC_RESISTANCE_OHMS;
        const p = dv * i;
        branchCurrents[component.id] = i;
        branchPowers[component.id] = p;
        totalBranchPowerW += p;
        addKcl(nets[0], i);
        addKcl(nets[1], -i);
      } else if (component.kind === 'dc_current_source') {
        const i = component.currentA;
        // Current i leaves nets[0] and enters nets[1]; passive sign convention power = (v0 - v1) * i
        const p = dv * i;
        branchCurrents[component.id] = i;
        branchPowers[component.id] = p;
        totalBranchPowerW += p;
        addKcl(nets[0], i);
        addKcl(nets[1], -i);
      } else if (component.kind === 'dc_voltage_source') {
        const isBlown = blownSources.has(component.id);
        let iOut = 0;
        let mode: SupplyOperatingMode = 'CV';

        if (isBlown) {
          mode = 'FUSE_BLOWN';
          iOut = 0;
          extraDiagnostics.push({
            code: 'FUSE_BLOWN',
            severity: 'error',
            message: `Power supply "${component.id}" fuse blown due to overcurrent`,
            componentId: component.id,
          });
        } else if (ccModeSources.has(component.id)) {
          mode = 'CC';
          iOut = ccModeSources.get(component.id)!;
          extraDiagnostics.push({
            code: 'CURRENT_LIMIT_CC',
            severity: 'warning',
            message: `Supply "${component.id}" entered Constant-Current (CC) limit at ${Math.abs(iOut).toFixed(3)} A (terminal ${dv.toFixed(3)} V)`,
            componentId: component.id,
          });
        } else {
          const vEntry = activeVSources.find((v) => v.comp.id === component.id)!;
          iOut = -linearRes.solution[vEntry.auxIdx];
        }

        // iOut is current delivered OUT of nets[0] (+) into the external circuit.
        // Under passive sign convention, power absorbed by source = -(v0 - v1) * iOut,
        // and current leaving nets[0] INTO the source is -iOut.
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
          setVoltageV: component.voltageV,
          terminalVoltageV: isBlown ? 0 : dv,
          outputCurrentA: iOut,
          currentLimitA: component.currentLimitA,
          fuseBlown: isBlown,
        };
      } else if (component.kind === 'dmm') {
        const reading = computeDmmReading(component, dv, blownDmms.has(component.id));
        dmmReadings[component.id] = reading;

        if (reading.fuseBlown) {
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
          const p = dv * iProbe;
          branchCurrents[component.id] = iProbe;
          branchPowers[component.id] = p;
          totalBranchPowerW += p;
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
          const p = dv * i;
          branchCurrents[component.id] = i;
          branchPowers[component.id] = p;
          totalBranchPowerW += p;
          if (shunt !== null) {
            addKcl(nets[0], i);
            addKcl(nets[1], -i);
          }
        }
      } else {
        branchCurrents[component.id] = 0;
        branchPowers[component.id] = 0;
      }
    }

    // Account for tiny G_min bleed dissipation in Tellegen audit
    for (const [net, g] of bleedNetG.entries()) {
      totalBranchPowerW += g * nodeVoltages[net] * nodeVoltages[net];
    }

    // Check KCL residual across all non-reference nodes (reference node satisfies KCL automatically by conservation)
    let kclMaxResidualA = 0;
    for (const net of netlist.nets) {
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
    };
  }

  return {
    converged: false,
    nodeVoltages,
    branchCurrents,
    branchPowers,
    supplyStates,
    dmmReadings,
    islands: finalIslands,
    kclMaxResidualA: Number.NaN,
    tellegenPowerErrorW: Number.NaN,
    diagnostics: [
      ...baseDiagnostics,
      ...extraDiagnostics,
      {
        code: 'NR_CONVERGENCE_WARNING',
        severity: 'error',
        message: 'DC protection mode loop exceeded maximum iterations',
      },
    ],
  };
}

function computeDmmReading(
  dmm: DMMProbeComponent,
  dv: number,
  fuseBlown: boolean,
): DmmReading {
  if (fuseBlown) {
    return {
      componentId: dmm.id,
      mode: dmm.mode,
      value: 0,
      unit: 'OFF',
      fuseBlown: true,
      overloadWarning: true,
    };
  }
  switch (dmm.mode) {
    case 'OFF':
      return { componentId: dmm.id, mode: 'OFF', value: 0, unit: 'OFF', fuseBlown: false, overloadWarning: false };
    case 'DC_VOLTS':
    case 'AC_VOLTS':
      return { componentId: dmm.id, mode: dmm.mode, value: dv, unit: 'V', fuseBlown: false, overloadWarning: false };
    case 'DC_UA': {
      const i = dv / DMM_IMPEDANCES.UA_SHUNT_OHMS;
      return { componentId: dmm.id, mode: 'DC_UA', value: i * 1e6, unit: 'uA', fuseBlown: false, overloadWarning: false };
    }
    case 'DC_MA': {
      const i = dv / DMM_IMPEDANCES.MA_SHUNT_OHMS;
      return { componentId: dmm.id, mode: 'DC_MA', value: i * 1e3, unit: 'mA', fuseBlown: false, overloadWarning: false };
    }
    case 'DC_10A': {
      const i = dv / DMM_IMPEDANCES.TEN_A_SHUNT_OHMS;
      return { componentId: dmm.id, mode: 'DC_10A', value: i, unit: 'A', fuseBlown: false, overloadWarning: false };
    }
    case 'OHMS':
    case 'DIODE': {
      // Compensate for DMM parallel voltmeter input conductance so 1 kOhm reads 1000.0 Ohm cleanly
      const iInternal = dv / DMM_IMPEDANCES.VOLTMETER_OHMS;
      const iExt = DMM_IMPEDANCES.OHMMETER_TEST_CURRENT_A - iInternal;
      const rMeasured = iExt > 1e-12 ? dv / iExt : Number.POSITIVE_INFINITY;
      const overloadWarning = dv < -0.2 || (dmm.mode === 'OHMS' && dv > 5.0 && iExt <= 1e-6);
      return {
        componentId: dmm.id,
        mode: dmm.mode,
        value: dmm.mode === 'DIODE' ? dv : rMeasured,
        unit: dmm.mode === 'DIODE' ? 'V' : 'Ohm',
        fuseBlown: false,
        overloadWarning,
      };
    }
  }
}
