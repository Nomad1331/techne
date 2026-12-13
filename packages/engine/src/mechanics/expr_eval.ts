export interface MathEvalResult {
  ok: boolean;
  value: number;
  error?: string;
}

type Token =
  | { type: 'num'; val: number }
  | { type: 'id'; name: string }
  | { type: 'op'; op: string }
  | { type: 'lp' }
  | { type: 'rp' }
  | { type: 'comma' };

const CONSTANTS: Record<string, number> = {
  PI: Math.PI,
  pi: Math.PI,
  E: Math.E,
  SQRT2: Math.SQRT2,
};

const FUNCTIONS_1: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  rad: (deg: number) => (deg * Math.PI) / 180,
  deg: (radVal: number) => (radVal * 180) / Math.PI,
};

const FUNCTIONS_2: Record<string, (a: number, b: number) => number> = {
  atan2: Math.atan2,
  hypot: Math.hypot,
  pow: Math.pow,
  min: Math.min,
  max: Math.max,
};

function tokenize(expr: string): { ok: true; tokens: Token[] } | { ok: false; error: string } {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
      if (j < expr.length && (expr[j] === 'e' || expr[j] === 'E')) {
        j++;
        if (j < expr.length && (expr[j] === '+' || expr[j] === '-')) j++;
        while (j < expr.length && /[0-9]/.test(expr[j])) j++;
      }
      const raw = expr.slice(i, j);
      const num = Number(raw);
      if (!Number.isFinite(num)) return { ok: false, error: `Invalid numeric literal '${raw}'` };
      tokens.push({ type: 'num', val: num });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[a-zA-Z0-9_]/.test(expr[j])) j++;
      tokens.push({ type: 'id', name: expr.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '(') { tokens.push({ type: 'lp' }); i++; continue; }
    if (ch === ')') { tokens.push({ type: 'rp' }); i++; continue; }
    if (ch === ',') { tokens.push({ type: 'comma' }); i++; continue; }
    if ('+-*/^'.includes(ch)) { tokens.push({ type: 'op', op: ch }); i++; continue; }
    return { ok: false, error: `Unexpected character '${ch}' in expression` };
  }
  return { ok: true, tokens };
}

/**
 * Zero-eval recursive-descent mathematical expression evaluator for AMRD-11 & AMRD-12
 * interactive programming exercises. Supports arithmetic, trig, rad/deg helpers, and variable scopes.
 */
export function evaluateMathExpression(
  expression: string,
  variables: Record<string, number> = {},
): MathEvalResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { ok: false, value: 0, error: 'Expression cannot be empty.' };
  }
  const lexed = tokenize(trimmed);
  if (!lexed.ok) {
    return { ok: false, value: 0, error: lexed.error };
  }
  const tokens = lexed.tokens;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => parseAddSub();

  const parseAddSub = (): number => {
    let val = parseMulDiv();
    while (true) {
      const t = peek();
      if (t?.type === 'op' && (t.op === '+' || t.op === '-')) {
        consume();
        const rhs = parseMulDiv();
        val = t.op === '+' ? val + rhs : val - rhs;
      } else {
        break;
      }
    }
    return val;
  };

  const parseMulDiv = (): number => {
    let val = parseUnary();
    while (true) {
      const t = peek();
      if (t?.type === 'op' && (t.op === '*' || t.op === '/')) {
        consume();
        const rhs = parseUnary();
        if (t.op === '/' && Math.abs(rhs) < 1e-15) {
          throw new Error('Division by zero in expression.');
        }
        val = t.op === '*' ? val * rhs : val / rhs;
      } else {
        break;
      }
    }
    return val;
  };

  const parseUnary = (): number => {
    const t = peek();
    if (t?.type === 'op' && (t.op === '+' || t.op === '-')) {
      consume();
      const v = parseUnary();
      return t.op === '-' ? -v : v;
    }
    return parsePow();
  };

  const parsePow = (): number => {
    const base = parsePrimary();
    const t = peek();
    if (t?.type === 'op' && t.op === '^') {
      consume();
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parsePrimary = (): number => {
    const t = consume();
    if (!t) throw new Error('Unexpected end of expression.');
    if (t.type === 'num') return t.val;
    if (t.type === 'lp') {
      const inner = parseExpr();
      const close = consume();
      if (close?.type !== 'rp') throw new Error('Missing closing parenthesis ")".');
      return inner;
    }
    if (t.type === 'id') {
      const next = peek();
      if (next?.type === 'lp') {
        consume();
        const args: number[] = [];
        if (peek()?.type !== 'rp') {
          while (true) {
            args.push(parseExpr());
            if (peek()?.type === 'comma') {
              consume();
              continue;
            }
            break;
          }
        }
        const close = consume();
        if (close?.type !== 'rp') throw new Error(`Missing ")" in call to ${t.name}(...).`);
        if (args.length === 1 && Object.hasOwn(FUNCTIONS_1, t.name)) {
          return FUNCTIONS_1[t.name](args[0]);
        }
        if (args.length === 2 && Object.hasOwn(FUNCTIONS_2, t.name)) {
          return FUNCTIONS_2[t.name](args[0], args[1]);
        }
        throw new Error(`Unsupported function or arity: ${t.name} with ${args.length} arg(s).`);
      }
      if (Object.hasOwn(variables, t.name)) return variables[t.name];
      if (Object.hasOwn(CONSTANTS, t.name)) return CONSTANTS[t.name];
      throw new Error(`Unknown identifier '${t.name}'.`);
    }
    throw new Error('Invalid syntax inside expression.');
  };

  try {
    const value = parseExpr();
    if (pos < tokens.length) {
      return { ok: false, value: 0, error: 'Unexpected trailing tokens in expression.' };
    }
    if (!Number.isFinite(value)) {
      return { ok: false, value: 0, error: 'Expression evaluated to NaN or Infinity.' };
    }
    return { ok: true, value };
  } catch (err) {
    return {
      ok: false,
      value: 0,
      error: err instanceof Error ? err.message : 'Invalid expression.',
    };
  }
}
