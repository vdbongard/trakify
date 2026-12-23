import { isObject } from '@helper/isObject';

export function mergeDeepCustom<T extends object>(target: T, ...sources: unknown[]): T {
  if (!sources.length) return target;
  const source = sources.shift();

  if (isObject(target) && isObject(source)) {
    const targetRecord: Record<string, unknown> = target;
    for (const key in source) {
      mergeEntry(targetRecord, key, source[key]);
    }
  }

  return mergeDeepCustom(target, ...sources);
}

function mergeObjectArrays(targetValue: unknown[], sourceValue: unknown[]): void {
  for (let i = 0; i < targetValue.length; i++) {
    const targetItem = targetValue[i];
    if (!targetItem) {
      sourceValue[i] = undefined;
      continue;
    }
    const sourceItem = sourceValue[i];
    if (!sourceItem) {
      sourceValue[i] = targetItem;
    } else if (isObject(targetItem)) {
      mergeDeepCustom(targetItem, sourceItem);
    }
  }
}

function mergeArrayEntry(
  targetRecord: Record<string, unknown>,
  key: string,
  targetValue: unknown[],
  sourceValue: unknown[],
): void {
  const hasObjects = targetValue.some(isObject) || sourceValue.some(isObject);
  if (!hasObjects) {
    targetRecord[key] = [...new Set([...targetValue, ...sourceValue])];
    return;
  }
  mergeObjectArrays(targetValue, sourceValue);
}

function mergeEntry(
  targetRecord: Record<string, unknown>,
  key: string,
  sourceValue: unknown,
): void {
  const targetValue = targetRecord[key];

  if (isObject(sourceValue)) {
    if (!targetValue) Object.assign(targetRecord, { [key]: {} });
    const nextTarget = targetRecord[key];
    if (isObject(nextTarget)) {
      mergeDeepCustom(nextTarget, sourceValue);
    }
    return;
  }

  if (Array.isArray(targetValue) && Array.isArray(sourceValue)) {
    mergeArrayEntry(targetRecord, key, targetValue, sourceValue);
    return;
  }

  Object.assign(targetRecord, { [key]: sourceValue });
}
