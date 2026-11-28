/** Tiny safe arithmetic evaluator so the LLM never does maths "in its head". Supports + - * / % ^ ( ) and
 *  functions sum(), avg(), min(), max(), round(x, d), abs(). No identifiers, no code execution. */
export function calculate(expr: string): number {
  const s = expr.replace(/,(?=\d{3}\b)/g, "").replace(/₹/g, "");
  let i = 0;
  const peek = () => s[i];
  const skip = () => {
    while (s[i] === " ") i++;
  };
  const num = (): number => {
    skip();
    const m = /^\d+(\.\d+)?([eE][-+]?\d+)?/.exec(s.slice(i));
    if (!m) throw new Error(`Unexpected '${s.slice(i, i + 8)}'`);
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const FN: Record<string, (a: number[]) => number> = {
    sum: (a) => a.reduce((x, y) => x + y, 0),
    avg: (a) => a.reduce((x, y) => x + y, 0) / a.length,
    min: (a) => Math.min(...a),
    max: (a) => Math.max(...a),
    abs: (a) => Math.abs(a[0]),
    round: (a) => Math.round(a[0] * 10 ** (a[1] ?? 0)) / 10 ** (a[1] ?? 0),
  };
  const primary = (): number => {
    skip();
    if (peek() === "(") {
      i++;
      const v = expr0();
      skip();
      if (s[i++] !== ")") throw new Error("Missing )");
      return v;
    }
    if (peek() === "-") {
      i++;
      return -primary();
    }
    const fm = /^[a-z]+/.exec(s.slice(i));
    if (fm) {
      const f = FN[fm[0]];
      if (!f) throw new Error(`Unknown function ${fm[0]}`);
      i += fm[0].length;
      skip();
      if (s[i++] !== "(") throw new Error("Expected ( after function");
      const args: number[] = [];
      skip();
      if (peek() !== ")") {
        for (;;) {
          args.push(expr0());
          skip();
          if (peek() === ",") {
            i++;
            continue;
          }
          break;
        }
      }
      if (s[i++] !== ")") throw new Error("Missing ) after arguments");
      return f(args);
    }
    return num();
  };
  const power = (): number => {
    const b = primary();
    skip();
    if (peek() === "^") {
      i++;
      return b ** power();
    }
    return b;
  };
  const term = (): number => {
    let v = power();
    for (;;) {
      skip();
      const c = peek();
      if (c === "*" || c === "/" || c === "%") {
        i++;
        const r = power();
        v = c === "*" ? v * r : c === "/" ? v / r : v % r;
      } else return v;
    }
  };
  const expr0 = (): number => {
    let v = term();
    for (;;) {
      skip();
      const c = peek();
      if (c === "+" || c === "-") {
        i++;
        const r = term();
        v = c === "+" ? v + r : v - r;
      } else return v;
    }
  };
  const v = expr0();
  skip();
  if (i < s.length) throw new Error(`Unexpected '${s.slice(i, i + 8)}'`);
  if (!Number.isFinite(v)) throw new Error("Result is not a finite number");
  return v;
}
