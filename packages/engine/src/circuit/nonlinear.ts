import {
  runCircuitSolver,
  type NonlinearDCSolution,
  type NonlinearDeviceState,
  type NonlinearSolveOptions,
} from './solver_core.js';
import type { CompiledNetlist } from './types.js';

export type { NonlinearDCSolution, NonlinearDeviceState, NonlinearSolveOptions };

/**
 * Solves any linear or nonlinear DC breadboard/abstract circuit via damped Newton-Raphson
 * with SPICE junction limiting (`pnjlim`), source-stepping continuation fallback,
 * galvanic island auto-referencing, `PHY 8240D` CC/fuse protection, and DMM impedance modeling.
 */
export function solveNonlinearDC(
  netlist: CompiledNetlist,
  options: NonlinearSolveOptions = {},
): NonlinearDCSolution {
  return runCircuitSolver(netlist, options);
}
