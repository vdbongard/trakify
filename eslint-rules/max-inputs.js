// @ts-check

const ANGULAR_CORE_SOURCE = '@angular/core';
const TARGET_DECORATORS = new Set(['Component', 'Directive']);
const SIGNAL_INPUT_FUNCTIONS = new Set(['input', 'model']);
const DEFAULT_MAX_INPUTS = 8;

/**
 * @typedef {{ source: string, imported: string }} ImportBinding
 * @typedef {{ named: Map<string, ImportBinding>, namespaces: Map<string, string> }} ProgramImports
 */

/**
 * @param {any} program
 * @returns {ProgramImports}
 */
function collectImports(program) {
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
 * @returns {any}
 */
function unwrapExpression(node) {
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
    break;
  }
  return current;
}

/**
 * @param {any} decorator
 * @param {ProgramImports} imports
 * @returns {{ name: string, source: string | null, decorator: any } | null}
 */
function resolveDecorator(decorator, imports) {
  const expression = decorator?.expression;
  if (!expression) return null;
  const target = expression.type === 'CallExpression' ? expression.callee : expression;
  if (!target) return null;

  if (target.type === 'Identifier') {
    const binding = imports.named.get(target.name);
    return binding
      ? { name: binding.imported, source: binding.source, decorator }
      : { name: target.name, source: null, decorator };
  }

  if (
    target.type === 'MemberExpression' &&
    !target.computed &&
    target.object?.type === 'Identifier' &&
    target.property?.type === 'Identifier'
  ) {
    const source = imports.namespaces.get(target.object.name);
    if (source !== undefined) {
      return { name: target.property.name, source, decorator };
    }
  }

  return null;
}

/**
 * @param {any} classNode
 * @param {ProgramImports} imports
 * @returns {{ kind: 'Component' | 'Directive', decorator: any } | null}
 */
function findTargetDecorator(classNode, imports) {
  for (const decorator of classNode.decorators ?? []) {
    const resolved = resolveDecorator(decorator, imports);
    if (!resolved || !TARGET_DECORATORS.has(resolved.name)) continue;
    if (resolved.source !== null && resolved.source !== ANGULAR_CORE_SOURCE) continue;
    return {
      kind: /** @type {'Component' | 'Directive'} */ (resolved.name),
      decorator,
    };
  }
  return null;
}

/**
 * Resolves `input()`, `input.required()`, `model()`, `model.required()`, including namespace calls.
 * @param {any} valueNode
 * @param {ProgramImports} imports
 * @returns {boolean}
 */
function isSignalInputInitializer(valueNode, imports) {
  if (!valueNode) return false;
  const expression = unwrapExpression(valueNode);
  if (!expression || expression.type !== 'CallExpression') return false;

  const callee = expression.callee;
  if (!callee) return false;

  if (callee.type === 'Identifier') {
    const binding = imports.named.get(callee.name);
    if (!binding) return false;
    return binding.source === ANGULAR_CORE_SOURCE && SIGNAL_INPUT_FUNCTIONS.has(binding.imported);
  }

  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property?.type === 'Identifier'
  ) {
    if (callee.object?.type === 'Identifier') {
      const namespaceSource = imports.namespaces.get(callee.object.name);
      if (namespaceSource === ANGULAR_CORE_SOURCE) {
        return SIGNAL_INPUT_FUNCTIONS.has(callee.property.name);
      }
      if (callee.property.name === 'required') {
        const binding = imports.named.get(callee.object.name);
        return (
          binding?.source === ANGULAR_CORE_SOURCE && SIGNAL_INPUT_FUNCTIONS.has(binding.imported)
        );
      }
    } else if (
      callee.property.name === 'required' &&
      callee.object?.type === 'MemberExpression' &&
      !callee.object.computed &&
      callee.object.object?.type === 'Identifier' &&
      callee.object.property?.type === 'Identifier'
    ) {
      const namespaceSource = imports.namespaces.get(callee.object.object.name);
      return (
        namespaceSource === ANGULAR_CORE_SOURCE &&
        SIGNAL_INPUT_FUNCTIONS.has(callee.object.property.name)
      );
    }
  }

  return false;
}

/**
 * @param {any} member
 * @param {ProgramImports} imports
 * @returns {boolean}
 */
function hasInputDecorator(member, imports) {
  for (const decorator of member.decorators ?? []) {
    const resolved = resolveDecorator(decorator, imports);
    if (!resolved || resolved.name !== 'Input') continue;
    if (resolved.source !== null && resolved.source !== ANGULAR_CORE_SOURCE) continue;
    return true;
  }
  return false;
}

/**
 * Counts entries declared in `@Component({ inputs: [...] })` / `@Directive({ inputs: [...] })`.
 * @param {any} decorator
 * @returns {number}
 */
function countMetadataInputs(decorator) {
  const expression = decorator?.expression;
  if (!expression || expression.type !== 'CallExpression') return 0;
  const metadata = expression.arguments?.[0];
  if (!metadata || metadata.type !== 'ObjectExpression') return 0;

  for (const property of metadata.properties ?? []) {
    if (property.type !== 'Property' || property.computed) continue;
    const keyName =
      property.key?.type === 'Identifier'
        ? property.key.name
        : property.key?.type === 'Literal'
          ? String(property.key.value)
          : null;
    if (keyName === 'inputs' && property.value?.type === 'ArrayExpression') {
      return property.value.elements.filter(Boolean).length;
    }
  }

  return 0;
}

/**
 * @param {any} classNode
 * @param {any} decorator
 * @param {ProgramImports} imports
 * @returns {number}
 */
function countClassInputs(classNode, decorator, imports) {
  let count = countMetadataInputs(decorator);

  for (const member of classNode.body?.body ?? []) {
    if (
      member.type === 'PropertyDefinition' ||
      member.type === 'TSAbstractPropertyDefinition' ||
      member.type === 'AccessorProperty' ||
      member.type === 'TSAbstractAccessorProperty'
    ) {
      if (isSignalInputInitializer(member.value, imports) || hasInputDecorator(member, imports)) {
        count += 1;
      }
      continue;
    }

    if (member.type === 'MethodDefinition' && (member.kind === 'set' || member.kind === 'get')) {
      if (hasInputDecorator(member, imports)) {
        count += 1;
      }
    }
  }

  return count;
}

/** @type {import('eslint').Rule.RuleModule} */
const maxInputs = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Limit the number of inputs on Angular @Component and @Directive classes to encourage clean composition.',
    },
    schema: [
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          max: {
            type: 'integer',
            minimum: 0,
          },
        },
      },
    ],
    messages: {
      tooManyInputs:
        '{{kind}} "{{name}}" has {{count}} inputs, which exceeds the maximum of {{max}}. Prefer content projection, hierarchical DI, directives, or cohesive domain models instead of adding more inputs.',
    },
  },
  create(context) {
    const max = context.options[0]?.max ?? DEFAULT_MAX_INPUTS;
    /** @type {ProgramImports} */
    let imports = { named: new Map(), namespaces: new Map() };

    /**
     * @param {any} classNode
     */
    function checkClass(classNode) {
      if (classNode.declare) return;

      const target = findTargetDecorator(classNode, imports);
      if (!target) return;

      const count = countClassInputs(classNode, target.decorator, imports);
      if (count <= max) return;

      context.report({
        node: classNode.id ?? classNode,
        messageId: 'tooManyInputs',
        data: {
          kind: target.kind,
          name: classNode.id?.name ?? '<anonymous>',
          count: String(count),
          max: String(max),
        },
      });
    }

    return {
      Program(node) {
        imports = collectImports(node);
      },
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
    };
  },
};

export default maxInputs;
