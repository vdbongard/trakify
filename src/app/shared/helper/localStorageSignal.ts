import { signal as createSignal, WritableSignal } from '@angular/core';
import { LocalStorage } from '@type/Enum';
import { isObject } from '@helper/isObject';
import { mergeDeepCustom } from '@helper/deepMerge';

export interface LocalStorageSignal<T> {
  signal: WritableSignal<T>;
  sync: () => void;
}

function readJson<T>(key: LocalStorage): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function writeJson(key: LocalStorage, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

export function createLocalStorageObjectSignal<T extends Record<string, unknown>>(
  key: LocalStorage,
  defaultValue: T,
): LocalStorageSignal<T> {
  const stored = readJson<unknown>(key);
  const initial = isObject(stored)
    ? (mergeDeepCustom(defaultValue, stored as Record<string, unknown>) as T)
    : ({ ...defaultValue } as T);

  const stateSignal = createSignal<T>(initial);
  writeJson(key, initial);

  return {
    signal: stateSignal,
    sync: (): void => {
      const next = { ...stateSignal() };
      stateSignal.set(next);
      writeJson(key, next);
    },
  };
}

export function createLocalStorageArraySignal<T>(key: LocalStorage): LocalStorageSignal<T[]> {
  const stored = readJson<unknown>(key);
  const initial = Array.isArray(stored) ? (stored as T[]) : [];
  const stateSignal = createSignal<T[]>(initial);

  return {
    signal: stateSignal,
    sync: (): void => {
      const next = [...stateSignal()];
      stateSignal.set(next);
      writeJson(key, next);
    },
  };
}
