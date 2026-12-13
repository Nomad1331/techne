import type {
  BreadboardCircuitInput,
  BreadboardOptions,
  CircuitComponent,
  CircuitDiagnostic,
  CompiledComponent,
  CompiledNetlist,
  ExternalTerminalSpec,
  NetId,
  TerminalRef,
  TopologyComparisonResult,
} from './types.js';

/**
 * Shared registry of physical bench terminals outside the breadboard
 * (Physitech PHY 8240D banana jacks, DMM sockets, Optical Bench photodiode pins).
 */
export class TerminalRegistry {
  private readonly terminals = new Map<TerminalRef, ExternalTerminalSpec>();

  constructor(initial: ExternalTerminalSpec[] = []) {
    for (const spec of initial) {
      this.register(spec);
    }
  }

  register(spec: ExternalTerminalSpec): void {
    if (!spec.id || !spec.id.trim()) {
      throw new Error('External terminal id must be non-empty');
    }
    this.terminals.set(spec.id, { ...spec });
  }

  has(id: TerminalRef): boolean {
    return this.terminals.has(id);
  }

  get(id: TerminalRef): ExternalTerminalSpec | undefined {
    return this.terminals.get(id);
  }

  list(): ExternalTerminalSpec[] {
    return Array.from(this.terminals.values());
  }
}

/**
 * Creates the standard SIES Lab Bench TerminalRegistry modeling:
 * - Physitech PHY 8240D Dual DC Power Supply (CH1+, CH1-, CH2+, CH2-)
 * - Digital Multimeter (COM, VOmA, 10A)
 * - Optical Rail Photodiode Mount (PD_ANODE, PD_CATHODE)
 */
export function createDefaultBenchRegistry(): TerminalRegistry {
  return new TerminalRegistry([
    { id: 'PHY8240D:CH1+', instrument: 'power_supply', label: 'CH1 + (Red)', polarity: 'positive' },
    { id: 'PHY8240D:CH1-', instrument: 'power_supply', label: 'CH1 - (Black)', polarity: 'negative' },
    { id: 'PHY8240D:CH2+', instrument: 'power_supply', label: 'CH2 + (Red)', polarity: 'positive' },
    { id: 'PHY8240D:CH2-', instrument: 'power_supply', label: 'CH2 - (Black)', polarity: 'negative' },
    { id: 'DMM:COM', instrument: 'multimeter', label: 'DMM COM (Black)', polarity: 'common' },
    { id: 'DMM:VOmA', instrument: 'multimeter', label: 'DMM V/Ohm/uA/mA (Red)', polarity: 'positive' },
    { id: 'DMM:10A', instrument: 'multimeter', label: 'DMM 10A Fused (Red)', polarity: 'positive' },
    { id: 'OPTICS:PD_ANODE', instrument: 'optical_bench', label: 'Photodiode Anode (P)', polarity: 'positive' },
    { id: 'OPTICS:PD_CATHODE', instrument: 'optical_bench', label: 'Photodiode Cathode (N)', polarity: 'negative' },
    { id: 'FGEN:SIG+', instrument: 'function_generator', label: 'Function Gen Output (Red)', polarity: 'signal' },
    { id: 'FGEN:GND', instrument: 'function_generator', label: 'Function Gen GND (Black)', polarity: 'neutral' },
    { id: 'CRO:CH1', instrument: 'oscilloscope', label: 'CRO CH1 Input Probe', polarity: 'signal' },
    { id: 'CRO:CH2', instrument: 'oscilloscope', label: 'CRO CH2 Output Probe', polarity: 'signal' },
    { id: 'CRO:GND', instrument: 'oscilloscope', label: 'CRO Ground Clip', polarity: 'neutral' },
    // Series RLC Decade Bench terminals (BEEE-05)
    { id: 'AC:SRC+', instrument: 'function_generator', label: 'AC Source Output (+)', polarity: 'signal' },
    { id: 'AC:SRC-', instrument: 'function_generator', label: 'AC Source Return (-)', polarity: 'neutral' },
    { id: 'AC:AMM_IN', instrument: 'multimeter', label: 'AC Ammeter IN', polarity: 'positive' },
    { id: 'AC:AMM_OUT', instrument: 'multimeter', label: 'AC Ammeter OUT', polarity: 'negative' },
    { id: 'AC:R_IN', instrument: 'ac_decade', label: 'Decade Resistor IN', polarity: 'signal' },
    { id: 'AC:R_OUT', instrument: 'ac_decade', label: 'Decade Resistor OUT', polarity: 'signal' },
    { id: 'AC:L_IN', instrument: 'ac_decade', label: 'Decade Inductor IN', polarity: 'signal' },
    { id: 'AC:L_OUT', instrument: 'ac_decade', label: 'Decade Inductor OUT', polarity: 'signal' },
    { id: 'AC:C_IN', instrument: 'ac_decade', label: 'Decade Capacitor IN', polarity: 'signal' },
    { id: 'AC:C_OUT', instrument: 'ac_decade', label: 'Decade Capacitor OUT', polarity: 'signal' },
    // 3-Phase Star / Delta Bench terminals (BEEE-06)
    { id: '3P:R_SUP', instrument: 'three_phase_panel', label: '3-Ph Supply Line R', polarity: 'signal' },
    { id: '3P:Y_SUP', instrument: 'three_phase_panel', label: '3-Ph Supply Line Y', polarity: 'signal' },
    { id: '3P:B_SUP', instrument: 'three_phase_panel', label: '3-Ph Supply Line B', polarity: 'signal' },
    { id: '3P:N_SUP', instrument: 'three_phase_panel', label: '3-Ph Supply Neutral N', polarity: 'neutral' },
    { id: '3P:Z1_A', instrument: 'three_phase_panel', label: 'Load Bank Z1 Terminal A', polarity: 'signal' },
    { id: '3P:Z1_B', instrument: 'three_phase_panel', label: 'Load Bank Z1 Terminal B', polarity: 'signal' },
    { id: '3P:Z2_A', instrument: 'three_phase_panel', label: 'Load Bank Z2 Terminal A', polarity: 'signal' },
    { id: '3P:Z2_B', instrument: 'three_phase_panel', label: 'Load Bank Z2 Terminal B', polarity: 'signal' },
    { id: '3P:Z3_A', instrument: 'three_phase_panel', label: 'Load Bank Z3 Terminal A', polarity: 'signal' },
    { id: '3P:Z3_B', instrument: 'three_phase_panel', label: 'Load Bank Z3 Terminal B', polarity: 'signal' },
    // Single-Phase Transformer OC/SC Bench terminals (BEEE-07)
    { id: 'XF:VAR_P1', instrument: 'ac_decade', label: 'Variac Phase Output', polarity: 'signal' },
    { id: 'XF:VAR_P2', instrument: 'ac_decade', label: 'Variac Neutral', polarity: 'neutral' },
    { id: 'XF:PRI_H1', instrument: 'ac_decade', label: 'Transformer Primary H1', polarity: 'signal' },
    { id: 'XF:PRI_H2', instrument: 'ac_decade', label: 'Transformer Primary H2', polarity: 'neutral' },
    { id: 'XF:SEC_X1', instrument: 'ac_decade', label: 'Transformer Secondary X1', polarity: 'signal' },
    { id: 'XF:SEC_X2', instrument: 'ac_decade', label: 'Transformer Secondary X2', polarity: 'neutral' },
    { id: 'XF:LOAD_A', instrument: 'ac_decade', label: 'Secondary Load Terminal A', polarity: 'signal' },
    { id: 'XF:LOAD_B', instrument: 'ac_decade', label: 'Secondary Load Terminal B', polarity: 'neutral' },
  ]);
}

class UnionFind {
  private readonly parent = new Map<string, string>();
  private readonly rank = new Map<string, number>();

  ensure(x: string): string {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
    }
    return x;
  }

  find(x: string): string {
    this.ensure(x);
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let curr = x;
    while (curr !== root) {
      const next = this.parent.get(curr)!;
      this.parent.set(curr, root);
      curr = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;

    const rka = this.rank.get(ra) ?? 0;
    const rkb = this.rank.get(rb) ?? 0;
    if (rka < rkb) {
      this.parent.set(ra, rb);
    } else if (rka > rkb) {
      this.parent.set(rb, ra);
    } else {
      // Deterministic tie-breaker so NetIds remain reproducible across runs
      if (ra <= rb) {
        this.parent.set(rb, ra);
        this.rank.set(ra, rka + 1);
      } else {
        this.parent.set(ra, rb);
        this.rank.set(rb, rkb + 1);
      }
    }
  }
}

const RAIL_ALIASES: Record<string, { bus: 'TOP_POS' | 'TOP_NEG' | 'BOT_POS' | 'BOT_NEG'; half?: 'L' | 'R' }> = {
  'TOP+': { bus: 'TOP_POS' },
  'TOP-': { bus: 'TOP_NEG' },
  'BOT+': { bus: 'BOT_POS' },
  'BOT-': { bus: 'BOT_NEG' },
};

/**
 * Resolves a breadboard coordinate (e.g. A10, E10, F15, TOP+, TOP+:12, BOT-:R)
 * to its internal conductive strip identifier, or null if invalid.
 *
 * Standard 830-tie-point geometry:
 * - Rows A-E at column c -> vertical 5-pin strip `STRIP:TOP:<c>`
 * - Rows F-J at column c -> vertical 5-pin strip `STRIP:BOT:<c>` (isolated across center trench)
 * - Power buses TOP+/TOP-/BOT+/BOT- -> continuous `BUS:<name>` or split `BUS:<name>:L|R`
 */
export function resolveBreadboardStrip(
  ref: TerminalRef,
  options: BreadboardOptions = {},
): string | null {
  const columns = options.columns ?? 63;
  const splitRails = options.splitRails ?? false;
  const trimmed = ref.trim().toUpperCase();

  // Terminal matrix hole: A1..E63 or F1..J63
  const matrixMatch = trimmed.match(/^([A-J])(\d{1,3})$/);
  if (matrixMatch) {
    const row = matrixMatch[1];
    const col = Number(matrixMatch[2]);
    if (!Number.isInteger(col) || col < 1 || col > columns) {
      return null;
    }
    const side = row <= 'E' ? 'TOP' : 'BOT';
    return `STRIP:${side}:${col}`;
  }

  // Power bus hole: TOP+, TOP-, BOT+, BOT-, optionally with :1..50 or :L/:R
  const railMatch = trimmed.match(/^(TOP\+|TOP-|BOT\+|BOT-)(?::([LR]|\d{1,2}))?$/);
  if (railMatch) {
    const base = RAIL_ALIASES[railMatch[1]];
    const suffix = railMatch[2];
    if (!splitRails) {
      if (suffix && suffix !== 'L' && suffix !== 'R') {
        const idx = Number(suffix);
        if (idx < 1 || idx > 50) return null;
      }
      return `BUS:${base.bus}`;
    }
    if (!suffix) {
      return `BUS:${base.bus}:L`;
    }
    if (suffix === 'L' || suffix === 'R') {
      return `BUS:${base.bus}:${suffix}`;
    }
    const idx = Number(suffix);
    if (idx < 1 || idx > 50) return null;
    const half = idx <= 25 ? 'L' : 'R';
    return `BUS:${base.bus}:${half}`;
  }

  return null;
}

/**
 * Resolves any terminal reference (either a breadboard coordinate, a registered
 * external terminal, or an explicit `NET:<name>` abstract node for pure solver tests).
 */
function resolveTerminalNode(
  ref: TerminalRef,
  registry: TerminalRegistry,
  options: BreadboardOptions,
): { nodeKey: string | null; diagnostic?: CircuitDiagnostic } {
  if (registry.has(ref)) {
    return { nodeKey: `EXT:${ref}` };
  }
  if (ref.startsWith('NET:')) {
    const netName = ref.slice(4).trim();
    if (!netName) {
      return {
        nodeKey: null,
        diagnostic: {
          code: 'INVALID_TERMINAL',
          severity: 'error',
          message: `Empty abstract net name in "${ref}"`,
          terminal: ref,
        },
      };
    }
    return { nodeKey: `ABS:${netName}` };
  }
  const strip = resolveBreadboardStrip(ref, options);
  if (strip) {
    return { nodeKey: strip };
  }
  if (ref.includes(':')) {
    const looksLikeBreadboardRail = /^(TOP\+|TOP-|BOT\+|BOT-):/i.test(ref);
    return {
      nodeKey: null,
      diagnostic: {
        code: looksLikeBreadboardRail ? 'INVALID_TERMINAL' : 'UNREGISTERED_EXTERNAL_TERMINAL',
        severity: 'error',
        message: looksLikeBreadboardRail
          ? `Invalid breadboard rail terminal "${ref}"`
          : `Unregistered external bench terminal "${ref}"`,
        terminal: ref,
      },
    };
  }
  return {
    nodeKey: null,
    diagnostic: {
      code: 'INVALID_TERMINAL',
      severity: 'error',
      message: `Invalid breadboard terminal "${ref}"`,
      terminal: ref,
    },
  };
}

/**
 * Returns true if a terminal reference resolves to a valid breadboard hole/rail,
 * registered bench terminal (PHY 8240D, DMM, OPTICS, AC, 3P, XF), or abstract NET:.
 */
export function isValidBenchTerminal(
  ref: TerminalRef,
  registry: TerminalRegistry = createDefaultBenchRegistry(),
  options: BreadboardOptions = {},
): boolean {
  if (typeof ref !== 'string' || !ref.trim()) {
    return false;
  }
  return resolveTerminalNode(ref, registry, options).nodeKey !== null;
}

/**
 * Compiles breadboard component placements + jumper wires + closed switches +
 * external bench leads into a canonical electrical netlist with diagnostics.
 */
export function compileBreadboardNetlist(
  input: BreadboardCircuitInput,
  registry: TerminalRegistry = createDefaultBenchRegistry(),
): CompiledNetlist {
  const options = input.breadboard ?? {};
  const wires = input.wires ?? [];
  const uf = new UnionFind();
  const diagnostics: CircuitDiagnostic[] = [];
  const referencedNodes = new Map<TerminalRef, string>();

  const registerRef = (ref: TerminalRef, componentId?: string): string | null => {
    const res = resolveTerminalNode(ref, registry, options);
    if (!res.nodeKey) {
      diagnostics.push({ ...res.diagnostic!, componentId });
      return null;
    }
    uf.ensure(res.nodeKey);
    referencedNodes.set(ref, res.nodeKey);
    return res.nodeKey;
  };

  for (const wire of wires) {
    const a = registerRef(wire.from, wire.id);
    const b = registerRef(wire.to, wire.id);
    if (a && b) {
      uf.union(a, b);
    }
  }

  for (const comp of input.components) {
    for (const pin of comp.pins) {
      registerRef(pin, comp.id);
    }
    if (comp.kind === 'switch' && comp.closed) {
      const a = referencedNodes.get(comp.pins[0]);
      const b = referencedNodes.get(comp.pins[1]);
      if (a && b) {
        uf.union(a, b);
      }
    }
  }

  // Build deterministic canonical NetIds (N1, N2, ...) ordered by first appearance
  const rootToNetId = new Map<string, NetId>();
  const netMembers: Record<NetId, string[]> = {};
  let nextNetNum = 1;

  const getNetId = (nodeKey: string): NetId => {
    const root = uf.find(nodeKey);
    let netId = rootToNetId.get(root);
    if (!netId) {
      netId = `N${nextNetNum++}`;
      rootToNetId.set(root, netId);
      netMembers[netId] = [];
    }
    return netId;
  };

  const terminalToNet: Record<TerminalRef, NetId> = {};
  for (const [term, nodeKey] of referencedNodes.entries()) {
    const netId = getNetId(nodeKey);
    terminalToNet[term] = netId;
    if (!netMembers[netId].includes(nodeKey)) {
      netMembers[netId].push(nodeKey);
    }
  }

  const compiledComponents: CompiledComponent[] = [];
  const pinCountPerNet = new Map<NetId, number>();

  for (const comp of input.components) {
    const isInactiveInNetCount =
      (comp.kind === 'dmm' && comp.mode === 'OFF') || (comp.kind === 'switch' && !comp.closed);
    const nets: NetId[] = [];
    let validPins = true;
    for (const pin of comp.pins) {
      const net = terminalToNet[pin];
      if (!net) {
        validPins = false;
      } else {
        nets.push(net);
        if (!isInactiveInNetCount) {
          pinCountPerNet.set(net, (pinCountPerNet.get(net) ?? 0) + 1);
        }
      }
    }
    if (validPins) {
      compiledComponents.push({ component: comp, nets });

      // Check shorted two-terminal or three-terminal component
      if (comp.kind !== 'switch' && nets.length >= 2 && new Set(nets).size === 1) {
        const isVoltageSource = comp.kind === 'dc_voltage_source';
        diagnostics.push({
          code: isVoltageSource ? 'SUPPLY_RAIL_SHORT' : 'SHORTED_COMPONENT',
          severity: isVoltageSource ? 'error' : 'warning',
          message: isVoltageSource
            ? `Supply "${comp.id}" positive and negative terminals are shorted on ${nets[0]}`
            : `Component "${comp.id}" (${comp.kind}) has all pins in the same breadboard strip/net (${nets[0]})`,
          componentId: comp.id,
          netId: nets[0],
        });
      }

      // Check DMM socket vs mode mismatches (e.g., VOmA socket while dial is on 10A)
      if (comp.kind === 'dmm' && comp.socket) {
        if (comp.mode === 'DC_10A' && comp.socket !== '10A') {
          diagnostics.push({
            code: 'DMM_SOCKET_MODE_MISMATCH',
            severity: 'error',
            message: `DMM "${comp.id}" dial is set to 10A while red lead is plugged into ${comp.socket}`,
            componentId: comp.id,
          });
        } else if (comp.mode !== 'DC_10A' && comp.mode !== 'OFF' && comp.socket === '10A') {
          diagnostics.push({
            code: 'DMM_SOCKET_MODE_MISMATCH',
            severity: 'error',
            message: `DMM "${comp.id}" dial is set to ${comp.mode} while red lead is in the 10A socket`,
            componentId: comp.id,
          });
        }
      }
    }
  }

  // Flag dangling single-connection component pins (ignoring intentional OFF DMMs or open switches)
  for (const { component, nets } of compiledComponents) {
    if (component.kind === 'dmm' && component.mode === 'OFF') continue;
    if (component.kind === 'switch' && !component.closed) continue;
    for (let i = 0; i < nets.length; i++) {
      if ((pinCountPerNet.get(nets[i]) ?? 0) === 1) {
        diagnostics.push({
          code: 'DANGLING_PIN',
          severity: 'warning',
          message: `Pin ${i + 1} (${component.pins[i]}) of "${component.id}" is disconnected on isolated net ${nets[i]}`,
          componentId: component.id,
          netId: nets[i],
          terminal: component.pins[i],
        });
      }
    }
  }

  if (input.components.length === 0) {
    diagnostics.push({
      code: 'EMPTY_CIRCUIT',
      severity: 'warning',
      message: 'Breadboard contains no circuit components',
    });
  }

  const nets = Object.keys(netMembers);
  return {
    nets,
    terminalToNet,
    netMembers,
    components: compiledComponents,
    diagnostics,
    stats: {
      activeNetCount: nets.length,
      componentCount: compiledComponents.length,
      wireCount: wires.length,
      hasErrors: diagnostics.some((d) => d.severity === 'error'),
    },
  };
}

function isSymmetricTwoPin(kind: CircuitComponent['kind']): boolean {
  return kind === 'resistor' || kind === 'capacitor' || kind === 'inductor' || kind === 'switch';
}

function signatureForComponent(c: CircuitComponent): string {
  switch (c.kind) {
    case 'resistor':
      return `resistor:${c.resistanceOhms}`;
    case 'capacitor':
      return `capacitor:${c.capacitanceF}`;
    case 'inductor':
      return `inductor:${c.inductanceH}`;
    case 'dc_voltage_source':
      return `dc_voltage_source:${c.voltageV}`;
    case 'dc_current_source':
      return `dc_current_source:${c.currentA}`;
    case 'diode':
      return 'diode';
    case 'zener':
      return `zener:${c.zenerVoltageV}`;
    case 'photodiode':
      return 'photodiode';
    case 'bjt_npn':
      return 'bjt_npn';
    case 'mosfet_n':
      return 'mosfet_n';
    case 'dmm':
      return `dmm:${c.mode}`;
    case 'switch':
      return `switch:${c.closed}`;
  }
}

/**
 * Checks whether a student's compiled breadboard circuit is electrically isomorphic
 * to a target circuit netlist — regardless of which columns/holes the student used,
 * and allowing reversed leads on symmetric components (resistors/capacitors/inductors),
 * while strictly enforcing polarity on sources, diodes, Zeners, photodiodes, BJTs, FETs.
 */
export function areTopologiesEquivalent(
  studentNetlist: CompiledNetlist,
  targetNetlist: CompiledNetlist,
  options: { checkValues?: boolean; dmmPolarStrict?: boolean } = {},
): TopologyComparisonResult {
  const checkValues = options.checkValues ?? true;
  const dmmPolarStrict = options.dmmPolarStrict ?? false;

  // Ignore closed switches after compilation (Union-Find already collapsed their nets)
  const activeStudent = studentNetlist.components.filter(
    (c) => !(c.component.kind === 'switch' && c.component.closed),
  );
  const activeTarget = targetNetlist.components.filter(
    (c) => !(c.component.kind === 'switch' && c.component.closed),
  );

  if (activeTarget.length === 0 || activeStudent.length === 0) {
    return { equivalent: false, reason: 'EMPTY_CIRCUIT' };
  }
  if (activeStudent.length !== activeTarget.length) {
    return {
      equivalent: false,
      reason: `COMPONENT_COUNT_MISMATCH (student=${activeStudent.length}, target=${activeTarget.length})`,
    };
  }

  const targetActiveNets = new Set<NetId>();
  for (const item of activeTarget) item.nets.forEach((n) => targetActiveNets.add(n));
  const studentActiveNets = new Set<NetId>();
  for (const item of activeStudent) item.nets.forEach((n) => studentActiveNets.add(n));

  if (targetActiveNets.size !== studentActiveNets.size) {
    return {
      equivalent: false,
      reason: `NET_COUNT_MISMATCH (student=${studentActiveNets.size}, target=${targetActiveNets.size})`,
    };
  }

  const keyOf = (c: CircuitComponent) => (checkValues ? signatureForComponent(c) : c.kind);
  const targetSorted = [...activeTarget].sort((a, b) =>
    keyOf(a.component).localeCompare(keyOf(b.component)),
  );

  // Quick multiset signature check before graph search
  const sigCount = new Map<string, number>();
  for (const s of activeStudent) sigCount.set(keyOf(s.component), (sigCount.get(keyOf(s.component)) ?? 0) + 1);
  for (const t of targetSorted) {
    const k = keyOf(t.component);
    const n = sigCount.get(k) ?? 0;
    if (n <= 0) {
      return { equivalent: false, reason: `MISSING_OR_MISMATCHED_COMPONENT:${k}` };
    }
    sigCount.set(k, n - 1);
  }

  const usedStudent = new Array<boolean>(activeStudent.length).fill(false);
  const t2s = new Map<NetId, NetId>();
  const s2t = new Map<NetId, NetId>();
  const compMap: Record<string, string> = {};

  function pinAssignments(tNets: NetId[], sNets: NetId[], kind: CircuitComponent['kind']): NetId[][] {
    if (tNets.length !== sNets.length) return [];
    const allowFlip = isSymmetricTwoPin(kind) || (kind === 'dmm' && !dmmPolarStrict);
    if (allowFlip && tNets.length === 2 && sNets[0] !== sNets[1]) {
      return [sNets, [sNets[1], sNets[0]]];
    }
    return [sNets];
  }

  function backtrack(idx: number): boolean {
    if (idx === targetSorted.length) {
      return true;
    }
    const targetItem = targetSorted[idx];
    const targetKey = keyOf(targetItem.component);

    for (let j = 0; j < activeStudent.length; j++) {
      if (usedStudent[j]) continue;
      const studentItem = activeStudent[j];
      if (keyOf(studentItem.component) !== targetKey) continue;

      const variants = pinAssignments(targetItem.nets, studentItem.nets, targetItem.component.kind);
      for (const sVariant of variants) {
        const addedMappings: Array<[NetId, NetId]> = [];
        let ok = true;

        for (let p = 0; p < targetItem.nets.length; p++) {
          const tNet = targetItem.nets[p];
          const sNet = sVariant[p];
          const existingS = t2s.get(tNet);
          const existingT = s2t.get(sNet);
          if (existingS !== undefined && existingS !== sNet) {
            ok = false;
            break;
          }
          if (existingT !== undefined && existingT !== tNet) {
            ok = false;
            break;
          }
          if (existingS === undefined) {
            t2s.set(tNet, sNet);
            s2t.set(sNet, tNet);
            addedMappings.push([tNet, sNet]);
          }
        }

        if (ok) {
          usedStudent[j] = true;
          compMap[targetItem.component.id] = studentItem.component.id;
          if (backtrack(idx + 1)) return true;
          delete compMap[targetItem.component.id];
          usedStudent[j] = false;
        }

        for (const [tNet, sNet] of addedMappings) {
          t2s.delete(tNet);
          s2t.delete(sNet);
        }
      }
    }
    return false;
  }

  if (!backtrack(0)) {
    return { equivalent: false, reason: 'TOPOLOGY_MISMATCH' };
  }

  const netMapping: Record<NetId, NetId> = {};
  for (const [t, s] of t2s.entries()) netMapping[t] = s;
  return { equivalent: true, netMapping, componentMapping: compMap };
}
