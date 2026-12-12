/**
 * Dense MNA linear matrix builder and partial-pivoted Gaussian elimination solver.
 * Shared across DC MNA, damped Newton-Raphson nonlinear iterations, and transient steps.
 */

export interface LinearSolveResult {
  ok: boolean;
  solution: Float64Array;
  minPivot: number;
  reason?: string;
}

export class DenseMatrixSystem {
  readonly size: number;
  readonly matrix: Float64Array;
  readonly rhs: Float64Array;

  constructor(size: number) {
    this.size = size;
    this.matrix = new Float64Array(size * size);
    this.rhs = new Float64Array(size);
  }

  add(row: number, col: number, value: number): void {
    if (row < 0 || col < 0 || row >= this.size || col >= this.size) return;
    this.matrix[row * this.size + col] += value;
  }

  addRhs(row: number, value: number): void {
    if (row < 0 || row >= this.size) return;
    this.rhs[row] += value;
  }

  /**
   * Stamps a 2-terminal conductance G between node index a and b
   * (where -1 represents the 0V reference node).
   */
  stampConductance(a: number, b: number, g: number): void {
    if (a >= 0) this.add(a, a, g);
    if (b >= 0) this.add(b, b, g);
    if (a >= 0 && b >= 0) {
      this.add(a, b, -g);
      this.add(b, a, -g);
    }
  }

  /**
   * Stamps a current source pushing currentA internally from fromIdx -> toIdx
   * (so +currentA enters the external circuit at toIdx and returns at fromIdx).
   */
  stampCurrentSource(fromIdx: number, toIdx: number, currentA: number): void {
    if (fromIdx >= 0) this.addRhs(fromIdx, -currentA);
    if (toIdx >= 0) this.addRhs(toIdx, currentA);
  }

  /**
   * Stamps a voltage source V between posIdx (+) and negIdx (-) using auxiliary
   * branch current variable auxIdx (with optional series internal resistance Rint).
   */
  stampVoltageSource(
    posIdx: number,
    negIdx: number,
    auxIdx: number,
    voltageV: number,
    internalResistanceOhms = 0,
  ): void {
    if (posIdx >= 0) {
      this.add(posIdx, auxIdx, 1);
      this.add(auxIdx, posIdx, 1);
    }
    if (negIdx >= 0) {
      this.add(negIdx, auxIdx, -1);
      this.add(auxIdx, negIdx, -1);
    }
    if (internalResistanceOhms > 0) {
      this.add(auxIdx, auxIdx, -internalResistanceOhms);
    }
    this.addRhs(auxIdx, voltageV);
  }

  solve(singularThreshold = 1e-15): LinearSolveResult {
    const n = this.size;
    if (n === 0) {
      return { ok: true, solution: new Float64Array(0), minPivot: 1 };
    }

    // Work on copies so caller can inspect original system if needed
    const a = new Float64Array(this.matrix);
    const b = new Float64Array(this.rhs);
    let minPivot = Number.POSITIVE_INFINITY;

    for (let k = 0; k < n; k++) {
      let maxRow = k;
      let maxVal = Math.abs(a[k * n + k]);
      for (let r = k + 1; r < n; r++) {
        const val = Math.abs(a[r * n + k]);
        if (val > maxVal) {
          maxVal = val;
          maxRow = r;
        }
      }

      if (!Number.isFinite(maxVal) || maxVal < singularThreshold) {
        return {
          ok: false,
          solution: new Float64Array(n),
          minPivot: maxVal,
          reason: `Singular or ill-conditioned MNA matrix at pivot ${k} (|pivot|=${maxVal})`,
        };
      }
      if (maxVal < minPivot) minPivot = maxVal;

      if (maxRow !== k) {
        for (let c = k; c < n; c++) {
          const tmp = a[k * n + c];
          a[k * n + c] = a[maxRow * n + c];
          a[maxRow * n + c] = tmp;
        }
        const tmpB = b[k];
        b[k] = b[maxRow];
        b[maxRow] = tmpB;
      }

      const pivot = a[k * n + k];
      for (let r = k + 1; r < n; r++) {
        const factor = a[r * n + k] / pivot;
        if (factor === 0) continue;
        a[r * n + k] = 0;
        for (let c = k + 1; c < n; c++) {
          a[r * n + c] -= factor * a[k * n + c];
        }
        b[r] -= factor * b[k];
      }
    }

    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let sum = b[r];
      for (let c = r + 1; c < n; c++) {
        sum -= a[r * n + c] * x[c];
      }
      const val = sum / a[r * n + r];
      if (!Number.isFinite(val)) {
        return {
          ok: false,
          solution: new Float64Array(n),
          minPivot,
          reason: `Non-finite solution produced at row ${r}`,
        };
      }
      x[r] = val;
    }

    return { ok: true, solution: x, minPivot };
  }
}
