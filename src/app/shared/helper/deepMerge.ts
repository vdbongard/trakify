import { isObject } from '@helper/isObject';

export function mergeDeepCustom<T extends object>(target: T, ...sources: unknown[]): T {
  if (!sources.length) return target;
  const source = sources.shift();

  if (isObject(target) && isObject(source)) {
    const targetRecord: Record<string, unknown> = target;
    for (const key in source) {
      const sourceValue = source[key];
      const targetValue = targetRecord[key];

      if (isObject(sourceValue)) {
        if (!targetValue) Object.assign(targetRecord, { [key]: {} });
        const nextTarget = targetRecord[key];
        if (isObject(nextTarget)) {
          mergeDeepCustom(nextTarget, sourceValue);
        }
      } else if (Array.isArray(targetValue) && Array.isArray(sourceValue)) {
        if (
          !targetValue.find((t: unknown): boolean => isObject(t)) &&
          !sourceValue.find((t: unknown): boolean => isObject(t))
        ) {
          targetRecord[key] = [...new Set([...targetValue, ...sourceValue])];
        } else {
          for (let i = 0; i < targetValue.length; i++) {
            const targetItem = targetValue[i];
            if (!targetItem) {
              sourceValue[i] = undefined;
              continue;
            }
            const sourceItem = sourceValue[i];
            if (sourceItem) {
              if (isObject(targetItem)) {
                mergeDeepCustom(targetItem, sourceItem);
              }
            } else {
              sourceValue[i] = targetItem;
            }
          }
        }
      } else {
        Object.assign(targetRecord, { [key]: sourceValue });
      }
    }
  }

  return mergeDeepCustom(target, ...sources);
}
