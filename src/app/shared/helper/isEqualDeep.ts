export function isEqualDeep(first: unknown, second: unknown): boolean {
  let normalizedFirst = first;
  let normalizedSecond = second;
  if (Array.isArray(first) && Array.isArray(second)) {
    normalizedFirst = [...first].sort();
    normalizedSecond = [...second].sort();
  }
  return JSON.stringify(normalizedFirst) === JSON.stringify(normalizedSecond);
}
