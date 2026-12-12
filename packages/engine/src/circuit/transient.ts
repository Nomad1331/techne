import { solveNonlinearDC } from './nonlinear.js';
import type {
  CircuitComponent,
  CircuitDiagnostic,
  CompiledNetlist,
  NetId,
} from './types.js';

export interface TransientStepOptions {
  dtS: number;
  durationS: number;
  /** Whether to compute initial DC operating point at t=0 before stepping. Default true. */
  initializeFromDC?: boolean;
}

export interface TransientSample {
  timeS: number;
  nodeVoltages: Record<NetId, number>;
  branchCurrents: Record<string, number>;
}

export interface TransientSolution {
  converged: boolean;
  steps: number;
  samples: TransientSample[];
  diagnostics: CircuitDiagnostic[];
}

function withTimeEvaluatedSources(netlist: CompiledNetlist, timeS: number): CompiledNetlist {
  return {
    ...netlist,
    components: netlist.components.map(({ component, nets }) => {
      if (component.kind === 'dc_voltage_source' && component.sineOverlay) {
        const { amplitudeV, frequencyHz, phaseRad = 0 } = component.sineOverlay;
        const vInst =
          component.voltageV + amplitudeV * Math.sin(2 * Math.PI * frequencyHz * timeS + phaseRad);
        const updated: CircuitComponent = { ...component, voltageV: vInst };
        return { component: updated, nets };
      }
      return { component, nets };
    }),
  };
}

/**
 * Solves nonlinear + reactive circuits over time using Backward-Euler companion models
 * and warm-started damped Newton-Raphson at every time step.
 * Enables authentic RC transients and BJT saturation/cutoff CRO clipping without Math.clamp.
 */
export function solveTransient(
  netlist: CompiledNetlist,
  options: TransientStepOptions,
): TransientSolution {
  const { dtS, durationS } = options;
  if (!Number.isFinite(dtS) || dtS <= 0 || !Number.isFinite(durationS) || durationS <= 0) {
    return {
      converged: false,
      steps: 0,
      samples: [],
      diagnostics: [
        ...netlist.diagnostics,
        {
          code: 'NR_CONVERGENCE_WARNING',
          severity: 'error',
          message: `Invalid transient stepping bounds dt=${dtS}, duration=${durationS}`,
        },
      ],
    };
  }

  const nSteps = Math.max(1, Math.round(durationS / dtS));
  const samples: TransientSample[] = [];
  const diagnostics: CircuitDiagnostic[] = [];

  // Initialize capacitor voltages & inductor currents
  const capVoltages = new Map<string, number>();
  const indCurrents = new Map<string, number>();
  let prevNodeVoltages: Record<NetId, number> = {};

  if (options.initializeFromDC ?? true) {
    const dcInit = solveNonlinearDC(withTimeEvaluatedSources(netlist, 0));
    if (!dcInit.converged) {
      return {
        converged: false,
        steps: 0,
        samples: [],
        diagnostics: dcInit.diagnostics,
      };
    }
    prevNodeVoltages = { ...dcInit.nodeVoltages };
    for (const { component, nets } of netlist.components) {
      if (component.kind === 'capacitor') {
        const vInit =
          component.initialVoltageV ??
          (dcInit.nodeVoltages[nets[0]] ?? 0) - (dcInit.nodeVoltages[nets[1]] ?? 0);
        capVoltages.set(component.id, vInit);
      } else if (component.kind === 'inductor') {
        const iInit = component.initialCurrentA ?? dcInit.branchCurrents[component.id] ?? 0;
        indCurrents.set(component.id, iInit);
      }
    }
    samples.push({
      timeS: 0,
      nodeVoltages: { ...dcInit.nodeVoltages },
      branchCurrents: { ...dcInit.branchCurrents },
    });
  } else {
    for (const net of netlist.nets) prevNodeVoltages[net] = 0;
    for (const { component } of netlist.components) {
      if (component.kind === 'capacitor') capVoltages.set(component.id, component.initialVoltageV ?? 0);
      if (component.kind === 'inductor') indCurrents.set(component.id, component.initialCurrentA ?? 0);
    }
    samples.push({
      timeS: 0,
      nodeVoltages: { ...prevNodeVoltages },
      branchCurrents: {},
    });
  }

  for (let k = 1; k <= nSteps; k++) {
    const t = k * dtS;
    const companions: Array<{
      componentId: string;
      nets: [NetId, NetId];
      gEq: number;
      iEq: number;
    }> = [];

    for (const { component, nets } of netlist.components) {
      if (component.kind === 'capacitor' && component.capacitanceF > 0) {
        const gC = component.capacitanceF / dtS;
        const vPrev = capVoltages.get(component.id) ?? 0;
        companions.push({
          componentId: component.id,
          nets: [nets[0], nets[1]],
          gEq: gC,
          iEq: -gC * vPrev,
        });
      } else if (component.kind === 'inductor' && component.inductanceH > 0) {
        const gL = dtS / component.inductanceH;
        const iPrev = indCurrents.get(component.id) ?? 0;
        companions.push({
          componentId: component.id,
          nets: [nets[0], nets[1]],
          gEq: gL,
          iEq: iPrev,
        });
      }
    }

    const stepNetlist = withTimeEvaluatedSources(netlist, t);
    const stepSol = solveNonlinearDC(stepNetlist, {
      initialVoltages: prevNodeVoltages,
      reactiveCompanions: companions,
    });

    if (!stepSol.converged) {
      diagnostics.push(...stepSol.diagnostics);
      return {
        converged: false,
        steps: k - 1,
        samples,
        diagnostics,
      };
    }

    prevNodeVoltages = { ...stepSol.nodeVoltages };

    for (const { component, nets } of netlist.components) {
      if (component.kind === 'capacitor') {
        capVoltages.set(
          component.id,
          (stepSol.nodeVoltages[nets[0]] ?? 0) - (stepSol.nodeVoltages[nets[1]] ?? 0),
        );
      } else if (component.kind === 'inductor') {
        indCurrents.set(component.id, stepSol.branchCurrents[component.id] ?? 0);
      }
    }

    samples.push({
      timeS: t,
      nodeVoltages: { ...stepSol.nodeVoltages },
      branchCurrents: { ...stepSol.branchCurrents },
    });
  }

  return {
    converged: true,
    steps: nSteps,
    samples,
    diagnostics,
  };
}
