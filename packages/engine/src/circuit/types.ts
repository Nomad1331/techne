/**
 * Canonical circuit & instrument types for @techne/engine.
 * Designed as pure DOM-free TypeScript contracts shared across solvers,
 * 2D schematic renderer, and 3D interactive benches.
 */

export type NetId = string;
export type TerminalRef = string;

export type InstrumentKind =
  | 'power_supply'
  | 'multimeter'
  | 'optical_bench'
  | 'function_generator'
  | 'oscilloscope'
  | 'ac_decade'
  | 'three_phase_panel'
  | 'custom';

export interface ExternalTerminalSpec {
  id: TerminalRef;
  instrument: InstrumentKind;
  label: string;
  polarity?: 'positive' | 'negative' | 'common' | 'signal' | 'neutral';
}

export interface JumperWire {
  id: string;
  from: TerminalRef;
  to: TerminalRef;
  color?: string;
}

export type DmmMode =
  | 'OFF'
  | 'DC_VOLTS'
  | 'AC_VOLTS'
  | 'DC_UA'
  | 'DC_MA'
  | 'DC_10A'
  | 'OHMS'
  | 'DIODE';

export interface ResistorComponent {
  id: string;
  kind: 'resistor';
  pins: [TerminalRef, TerminalRef];
  resistanceOhms: number;
}

export interface CapacitorComponent {
  id: string;
  kind: 'capacitor';
  pins: [TerminalRef, TerminalRef];
  capacitanceF: number;
  initialVoltageV?: number;
}

export interface InductorComponent {
  id: string;
  kind: 'inductor';
  pins: [TerminalRef, TerminalRef];
  inductanceH: number;
  initialCurrentA?: number;
}

export interface DCVoltageSourceComponent {
  id: string;
  kind: 'dc_voltage_source';
  /** [positive, negative] */
  pins: [TerminalRef, TerminalRef];
  voltageV: number;
  /** Optional internal series resistance (Ohms). Default 0 (or small physical Rint). */
  internalResistanceOhms?: number;
  /** Optional current-limit foldback modeling Physitech PHY 8240D CC mode (Amps). */
  currentLimitA?: number;
  /** Optional hard fuse threshold (Amps) above which fuse blows. */
  fuseLimitA?: number;
  /** True when the channel fuse is blown (forces open/0V until reset). */
  fuseBlown?: boolean;
  /** Optional channel label e.g. 'PHY8240D:CH1' */
  channelId?: string;
  /** Optional AC/Sine excitation overlay for transient simulations (amplitude peak V, freq Hz, phase rad). */
  sineOverlay?: {
    amplitudeV: number;
    frequencyHz: number;
    phaseRad?: number;
  };
}

export interface DCCurrentSourceComponent {
  id: string;
  kind: 'dc_current_source';
  /** Current enters pins[0] from the external circuit and exits pins[1] into the circuit (so pins[1] receives +currentA). */
  pins: [TerminalRef, TerminalRef];
  currentA: number;
}

export interface DiodeComponent {
  id: string;
  kind: 'diode';
  /** [anode, cathode] */
  pins: [TerminalRef, TerminalRef];
  saturationCurrentA?: number;
  idealityN?: number;
  seriesResistanceOhms?: number;
}

export interface ZenerDiodeComponent {
  id: string;
  kind: 'zener';
  /** [anode, cathode] */
  pins: [TerminalRef, TerminalRef];
  zenerVoltageV: number;
  zenerResistanceOhms?: number;
  saturationCurrentA?: number;
  idealityN?: number;
  kneeCurrentA?: number;
}

export interface PhotodiodeComponent {
  id: string;
  kind: 'photodiode';
  /** [anode, cathode] */
  pins: [TerminalRef, TerminalRef];
  /** Optical filter wavelength in nanometers (e.g. 405, 470, 525, 590, 635, 850) or 'dark'. */
  wavelengthNm: number | 'dark';
  /** Incident optical irradiance in mW/cm^2 (0 when dark cap installed). */
  irradianceMwCm2: number;
  /** Active illuminated sensor area in cm^2 (default 0.04 cm^2 = 4 mm^2). */
  activeAreaCm2?: number;
  saturationCurrentA?: number;
  idealityN?: number;
  shuntResistanceOhms?: number;
  seriesResistanceOhms?: number;
}

export interface NPNBJTComponent {
  id: string;
  kind: 'bjt_npn';
  /** [collector, base, emitter] */
  pins: [TerminalRef, TerminalRef, TerminalRef];
  betaF?: number;
  betaR?: number;
  saturationCurrentA?: number;
  earlyVoltageV?: number;
}

export interface NMOSFETComponent {
  id: string;
  kind: 'mosfet_n';
  /** [drain, gate, source] */
  pins: [TerminalRef, TerminalRef, TerminalRef];
  thresholdV?: number;
  kN?: number;
  lambda?: number;
}

export interface DMMProbeComponent {
  id: string;
  kind: 'dmm';
  /** [positive_probe (VOmA or 10A), negative_probe (COM)] */
  pins: [TerminalRef, TerminalRef];
  mode: DmmMode;
  socket?: 'VOmA' | '10A';
  fuseBlown?: boolean;
}

export interface SwitchComponent {
  id: string;
  kind: 'switch';
  pins: [TerminalRef, TerminalRef];
  closed: boolean;
}

export type CircuitComponent =
  | ResistorComponent
  | CapacitorComponent
  | InductorComponent
  | DCVoltageSourceComponent
  | DCCurrentSourceComponent
  | DiodeComponent
  | ZenerDiodeComponent
  | PhotodiodeComponent
  | NPNBJTComponent
  | NMOSFETComponent
  | DMMProbeComponent
  | SwitchComponent;

export type DiagnosticSeverity = 'info' | 'warning' | 'error';

export type DiagnosticCode =
  | 'INVALID_TERMINAL'
  | 'UNREGISTERED_EXTERNAL_TERMINAL'
  | 'SHORTED_COMPONENT'
  | 'DANGLING_PIN'
  | 'SUPPLY_RAIL_SHORT'
  | 'DMM_SOCKET_MODE_MISMATCH'
  | 'DMM_OVERLOAD_RISK'
  | 'IDEAL_VOLTAGE_LOOP'
  | 'FLOATING_ISLAND'
  | 'CURRENT_LIMIT_CC'
  | 'FUSE_BLOWN'
  | 'OPEN_CIRCUIT'
  | 'NR_CONVERGENCE_WARNING'
  | 'EMPTY_CIRCUIT';

export interface CircuitDiagnostic {
  code: DiagnosticCode;
  severity: DiagnosticSeverity;
  message: string;
  componentId?: string;
  netId?: NetId;
  terminal?: TerminalRef;
}

export interface BreadboardOptions {
  /** Standard 63-column 830-tie-point board by default. */
  columns?: number;
  /** Whether horizontal power rails split at the center gap (columns 1..30 vs 32..63). Default false. */
  splitRails?: boolean;
}

export interface BreadboardCircuitInput {
  components: CircuitComponent[];
  wires?: JumperWire[];
  breadboard?: BreadboardOptions;
}

export interface CompiledComponent {
  component: CircuitComponent;
  nets: NetId[];
}

export interface CompiledNetlist {
  nets: NetId[];
  /** Maps every referenced TerminalRef (breadboard holes & external terminals) -> NetId. */
  terminalToNet: Record<TerminalRef, NetId>;
  /** Reverse map: NetId -> physical strip/terminal descriptors merged into this net. */
  netMembers: Record<NetId, string[]>;
  components: CompiledComponent[];
  diagnostics: CircuitDiagnostic[];
  stats: {
    activeNetCount: number;
    componentCount: number;
    wireCount: number;
    hasErrors: boolean;
  };
}

export interface TopologyComparisonResult {
  equivalent: boolean;
  reason?: string;
  /** Maps target net ID -> matched student net ID when equivalent is true. */
  netMapping?: Record<NetId, NetId>;
  /** Maps target component ID -> matched student component ID when equivalent is true. */
  componentMapping?: Record<string, string>;
}
