// The four operations a banner can carry, and nothing else (design §14: no remainders,
// negatives, fractions or multi-operation banners).

export type OpKind = 'add' | 'sub' | 'mul' | 'div';

export interface Op {
  kind: OpKind;
  n: number;
}

/** Every count the game ever shows lives in this range (design §6b, constraint 3). */
export const MIN_COUNT = 1;
export const MAX_COUNT = 999;

/** The result of applying an op, or null when it would leave 1–999 or not divide exactly. */
export function apply(count: number, op: Op): number | null {
  let r: number;
  switch (op.kind) {
    case 'add':
      r = count + op.n;
      break;
    case 'sub':
      r = count - op.n;
      break;
    case 'mul':
      r = count * op.n;
      break;
    case 'div':
      if (count % op.n !== 0) return null;
      r = count / op.n;
      break;
  }
  return r >= MIN_COUNT && r <= MAX_COUNT && Number.isInteger(r) ? r : null;
}

/** A sequence of ops (a fork road is two); null if any step is invalid. */
export function applyAll(count: number, ops: readonly Op[]): number | null {
  let c: number | null = count;
  for (const op of ops) {
    if (c === null) return null;
    c = apply(c, op);
  }
  return c;
}

export interface OpSigns {
  mul: string;
  div: string;
}

/** The minus is U+2212, not a hyphen (design §11). */
export const MINUS = '−';

export function opSymbol(kind: OpKind, signs: OpSigns): string {
  switch (kind) {
    case 'add':
      return '+';
    case 'sub':
      return MINUS;
    case 'mul':
      return signs.mul;
    case 'div':
      return signs.div;
  }
}

/** "+8", "×3", "÷2" — what a banner says. */
export function opLabel(op: Op, signs: OpSigns): string {
  return `${opSymbol(op.kind, signs)}${op.n}`;
}

/** "5 + 5 = 10" — what the card says. */
export function sumText(count: number, ops: readonly Op[], signs: OpSigns): string {
  let text = String(count);
  let c: number | null = count;
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    if (i > 0) text = `(${text})`;
    text += ` ${opSymbol(op.kind, signs)} ${op.n}`;
    c = c === null ? null : apply(c, op);
  }
  return `${text} = ${c ?? '?'}`;
}
