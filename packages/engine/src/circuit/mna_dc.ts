import {
  DMM_IMPEDANCES,
  computeDmmReading,
  detectIdealVoltageLoops,
  discoverGalvanicIslands,
  dmmFuseThreshold,
  getDmmShuntResistance,
  runCircuitSolver,
  type DCSolution,
  type DmmReading,
  type GalvanicIsland,
  type SupplyOperatingMode,
  type SupplyState,
} from './solver_core.js';
import type { CompiledNetlist } from './types.js';

export {
  DMM_IMPEDANCES,
  computeDmmReading,
  detectIdealVoltageLoops,
  discoverGalvanicIslands,
  dmmFuseThreshold,
  getDmmShuntResistance,
};
export type { DCSolution, DmmReading, GalvanicIsland, SupplyOperatingMode, SupplyState };

/**
 * Solves a purely linear DC breadboard/abstract circuit via Modified Nodal Analysis.
 * Rejects nonlinear semiconductor components cleanly (use solveNonlinearDC() for those).
 */
export function solveDC(netlist: CompiledNetlist): DCSolution {
  return runCircuitSolver(netlist, { linearOnly: true });
}
