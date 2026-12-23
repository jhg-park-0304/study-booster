/**
 * Evaluates a `check` expression: the arithmetic a lesson gives so its answers can be recomputed.
 *
 * The language is deliberately tiny — numbers, arrays, operators, and a fixed set of functions.
 * It has no names to assign, no branches and no loops, so a lesson cannot smuggle a program into it,
 * and it is parsed here rather than handed to the JavaScript engine.
 */
type Value = number | number[];

export class ExprError extends Error {}

const MAX_SOURCE = 500;
const MAX_ARRAY = 1_000_000;

const num = (v: Value, what: string): number => {
  if (typeof v !== "number") throw new ExprError(`${what} must be a number, not an array`);
  return v;
};
const arr = (v: Value, what: string): number[] => {
  if (typeof v === "number") throw new ExprError(`${what} must be an array`);
  return v;
};
const nonEmpty = (a: number[], fn: string) => {
  if (a.length === 0) throw new ExprError(`${fn}: empty array`);
  return a;
};
const sized = (n: number) => {
  if (!Number.isInteger(n) || n < 0 || n > MAX_ARRAY) throw new ExprError(`array length must be a whole number up to ${MAX_ARRAY}`);
  return n;
};
/** One array argument, or the arguments themselves: min([1, 2]) and min(1, 2) both work. */
const spread = (args: Value[], fn: string) =>
  nonEmpty(args.length === 1 && typeof args[0] !== "number" ? args[0]! : args.map((a) => num(a, `${fn} argument`)), fn);

const FUNCTIONS: Record<string, (args: Value[]) => Value> = {
  min: (a) => Math.min(...spread(a, "min")),
  max: (a) => Math.max(...spread(a, "max")),
  abs: (a) => Math.abs(num(a[0]!, "abs argument")),
  floor: (a) => Math.floor(num(a[0]!, "floor argument")),
  ceil: (a) => Math.ceil(num(a[0]!, "ceil argument")),
  sqrt: (a) => Math.sqrt(num(a[0]!, "sqrt argument")),
  log: (a) => Math.log(num(a[0]!, "log argument")),
  log10: (a) => Math.log10(num(a[0]!, "log10 argument")),
  round: (a) => {
    const scale = 10 ** (a.length > 1 ? num(a[1]!, "round digits") : 0);
    return Math.round(num(a[0]!, "round argument") * scale) / scale;
  },
  repeat: (a) => new Array<number>(sized(num(a[1]!, "repeat count"))).fill(num(a[0]!, "repeat value")),
  concat: (a) => {
    const parts = a.map((v) => arr(v, "concat argument"));
    sized(parts.reduce((n, p) => n + p.length, 0));
    return parts.flat();
  },
  sum: (a) => arr(a[0]!, "sum argument").reduce((s, v) => s + v, 0),
  mean: (a) => {
    const values = nonEmpty(arr(a[0]!, "mean argument"), "mean");
    return values.reduce((s, v) => s + v, 0) / values.length;
  },
  count: (a) => {
    const target = num(a[1]!, "count value");
    return arr(a[0]!, "count array").filter((v) => v === target).length;
  },
  /** Nearest rank: the value at position ceil(p / 100 × n) once sorted. */
  percentile: (a) => {
    const values = [...nonEmpty(arr(a[0]!, "percentile array"), "percentile")].sort((x, y) => x - y);
    const p = num(a[1]!, "percentile p");
    if (p < 0 || p > 100) throw new ExprError("percentile p must be between 0 and 100");
    return values[Math.max(1, Math.ceil((p / 100) * values.length)) - 1]!;
  },
};
const ARITY: Record<string, [number, number]> = {
  min: [1, Infinity], max: [1, Infinity], abs: [1, 1], floor: [1, 1], ceil: [1, 1], sqrt: [1, 1], log: [1, 1], log10: [1, 1],
  round: [1, 2], repeat: [2, 2], concat: [1, Infinity], sum: [1, 1], mean: [1, 1], count: [2, 2], percentile: [2, 2],
};

const TOKEN = /\s*(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[a-z][a-z0-9]*|\*\*|[-+*/(),[\]])/y;

function tokenize(source: string): string[] {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (!match) {
      if (source.slice(at).trim() === "") break;
      throw new ExprError(`unexpected "${source.slice(at).trim()[0]}"`);
    }
    tokens.push(match[1]!);
  }
  return tokens;
}

/** Returns the number the expression works out to. Throws ExprError on anything it does not understand. */
export function evaluate(source: string): number {
  if (source.length > MAX_SOURCE) throw new ExprError(`expression is longer than ${MAX_SOURCE} characters`);
  const tokens = tokenize(source);
  let pos = 0;
  const peek = () => tokens[pos];
  const take = (expected?: string) => {
    const token = tokens[pos++];
    if (token === undefined) throw new ExprError("expression ends too soon");
    if (expected !== undefined && token !== expected) throw new ExprError(`expected "${expected}" but found "${token}"`);
    return token;
  };
  const list = (close: string): Value[] => {
    const items: Value[] = [];
    if (peek() !== close) {
      do items.push(sum()); while (peek() === "," && take());
    }
    take(close);
    return items;
  };

  function primary(): Value {
    const token = take();
    if (/^\d/.test(token)) return Number(token);
    if (token === "(") { const v = sum(); take(")"); return v; }
    if (token === "[") {
      const items = list("]").map((v) => num(v, "array item"));
      sized(items.length);
      return items;
    }
    if (/^[a-z]/.test(token)) {
      const fn = FUNCTIONS[token];
      if (!fn) throw new ExprError(`unknown function "${token}"`);
      take("(");
      const args = list(")");
      const [least, most] = ARITY[token]!;
      if (args.length < least || args.length > most) throw new ExprError(`${token} takes ${least === most ? least : `${least} or more`} argument(s)`);
      return fn(args);
    }
    throw new ExprError(`unexpected "${token}"`);
  }
  // ** binds tighter than a leading minus and groups to the right: -2 ** 2 is -4, 2 ** 3 ** 2 is 2 ** 9.
  function power(): Value {
    const base = primary();
    if (peek() !== "**") return base;
    take();
    return num(base, "left of **") ** num(unary(), "right of **");
  }
  function unary(): Value {
    if (peek() === "-") { take(); return -num(unary(), "operand of -"); }
    return power();
  }
  function product(): Value {
    let left = unary();
    while (peek() === "*" || peek() === "/") {
      const op = take();
      const right = num(unary(), `right of ${op}`);
      left = op === "*" ? num(left, "left of *") * right : num(left, "left of /") / right;
    }
    return left;
  }
  function sum(): Value {
    let left = product();
    while (peek() === "+" || peek() === "-") {
      const op = take();
      const right = num(product(), `right of ${op}`);
      left = op === "+" ? num(left, "left of +") + right : num(left, "left of -") - right;
    }
    return left;
  }

  const result = sum();
  if (pos < tokens.length) throw new ExprError(`unexpected "${tokens[pos]}"`);
  const value = num(result, "the result");
  if (!Number.isFinite(value)) throw new ExprError("the result is not a finite number");
  return value;
}
