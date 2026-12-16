export interface FirebaseHeaderEntry {
  key: string;
  value: string;
}

export interface FirebaseHeaderRule {
  source: string;
  headers: FirebaseHeaderEntry[];
}

export interface CompiledFirebaseHeaderRule {
  pattern: RegExp;
  headers: FirebaseHeaderEntry[];
}

export function compileFirebaseHeaderRules(
  rules: readonly FirebaseHeaderRule[],
): CompiledFirebaseHeaderRule[];
export function mergeHeaders(...headerSets: Record<string, string>[]): Record<string, string>;
export function resolveFirebaseHeaders(
  pathname: string,
  compiledRules: CompiledFirebaseHeaderRule[],
): Record<string, string>;
