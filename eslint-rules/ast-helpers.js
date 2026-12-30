// @ts-check

/**
 * @typedef {{ source: string, imported: string }} ImportBinding
 * @typedef {{ named: Map<string, ImportBinding>, namespaces: Map<string, string> }} ProgramImports
 */

/**
 * @param {any} program
 * @returns {ProgramImports}
 */
export function collectProgramImports(program) {
  /** @type {Map<string, ImportBinding>} */
  const named = new Map();
  /** @type {Map<string, string>} */
  const namespaces = new Map();

  for (const statement of program.body ?? []) {
    if (statement.type !== 'ImportDeclaration') continue;
    const source = statement.source?.value;
    if (typeof source !== 'string') continue;

    for (const specifier of statement.specifiers ?? []) {
      if (specifier.type === 'ImportSpecifier') {
        const imported =
          specifier.imported?.type === 'Identifier'
            ? specifier.imported.name
            : String(specifier.imported?.value ?? '');
        const local = specifier.local?.name;
        if (imported && local) {
          named.set(local, { source, imported });
        }
      } else if (specifier.type === 'ImportNamespaceSpecifier') {
        const local = specifier.local?.name;
        if (local) {
          namespaces.set(local, source);
        }
      }
    }
  }

  return { named, namespaces };
}

/**
 * @param {any} node
 * @param {{ unwrapLogical?: boolean }} [options]
 * @returns {any}
 */
export function unwrapExpression(node, options) {
  const unwrapLogical = Boolean(options?.unwrapLogical);
  let current = node;
  while (current) {
    if (
      current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'ChainExpression'
    ) {
      current = current.expression;
      continue;
    }
    if (
      unwrapLogical &&
      current.type === 'LogicalExpression' &&
      (current.operator === '??' || current.operator === '||')
    ) {
      current = current.left;
      continue;
    }
    break;
  }
  return current;
}
