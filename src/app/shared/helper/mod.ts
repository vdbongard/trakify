export function mod(dividend: number | undefined, divisor: number | undefined): number {
  if (dividend === undefined || divisor === undefined) return 0;
  return ((dividend % divisor) + divisor) % divisor;
}
