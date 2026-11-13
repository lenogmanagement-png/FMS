import Decimal from "decimal.js";
export function money(value: Decimal.Value) {
  return new Decimal(value)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toFixed(2);
}
export function balanced(lines: { debit: string; credit: string }[]) {
  return (
    lines.length >= 2 &&
    lines
      .reduce((s, l) => s.plus(l.debit).minus(l.credit), new Decimal(0))
      .isZero()
  );
}
export { Decimal };
