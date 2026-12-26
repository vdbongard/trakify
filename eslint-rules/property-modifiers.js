// @ts-check

const ACCESSIBILITY_VALUES = ['private', 'protected', 'public', 'none'];
const POST_ACCESSIBILITY_MODIFIERS = /** @type {const} */ (['static', 'override', 'readonly']);

/** @type {any} */
const RULE_SPEC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['match', 'modifiers'],
  properties: {
    match: {
      type: 'object',
      additionalProperties: false,
      properties: {
        initializerCall: {
          type: 'object',
          additionalProperties: false,
          required: ['name'],
          properties: {
            name: {
              oneOf: [
                { type: 'string' },
                { type: 'array', items: { type: 'string' }, minItems: 1 },
              ],
            },
            from: {
              oneOf: [
                { type: 'string' },
                { type: 'array', items: { type: 'string' }, minItems: 1 },
              ],
            },
            allowMemberCall: { type: 'boolean' },
          },
        },
        namePattern: { type: 'string' },
        static: { type: 'boolean' },
        decorators: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
        },
        classDecorators: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
        },
      },
    },
    modifiers: {
      type: 'object',
      additionalProperties: false,
      minProperties: 1,
      properties: {
        accessibility: {
          oneOf: [
            { type: 'string', enum: ACCESSIBILITY_VALUES },
            {
              type: 'array',
              items: { type: 'string', enum: ACCESSIBILITY_VALUES },
              minItems: 1,
              uniqueItems: true,
            },
          ],
        },
        readonly: { type: 'boolean' },
        static: { type: 'boolean' },
        override: { type: 'boolean' },
        declare: { type: 'boolean' },
      },
    },
    description: { type: 'string' },
  },
};

/**
 * @typedef {{ source: string, imported: string }} ImportBinding
 * @typedef {{ named: Map<string, ImportBinding>, namespaces: Map<string, string> }} ProgramImports
 * @typedef {{ spec: any, namePattern: RegExp | null }} CompiledSpec
 * @typedef {{ required: string[], forbidden: string[], accessibilityOptions: string[] | null }} ModifierEvaluation
 */

/**
 * @param {string | string[] | undefined} value
 * @returns {string[] | null}
 */
function toArray(value) {
  if (value === undefined) return null;
  return Array.isArray(value) ? value : [value];
}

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
    if (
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

/**
 * @param {any} decorator
 * @param {ProgramImports} imports
 * @returns {string | null}
 */
function getDecoratorName(decorator, imports) {
  const expression = decorator?.expression;
  if (!expression) return null;
  const target = expression.type === 'CallExpression' ? expression.callee : expression;
  if (!target) return null;

  if (target.type === 'Identifier') {
    const binding = imports.named.get(target.name);
    return binding ? binding.imported : target.name;
  }
  if (
    target.type === 'MemberExpression' &&
    !target.computed &&
    target.object?.type === 'Identifier' &&
    target.property?.type === 'Identifier' &&
    imports.namespaces.has(target.object.name)
  ) {
    return target.property.name;
  }
  return null;
}

/**
 * @param {any[] | undefined} decorators
 * @param {string[]} expectedNames
 * @param {ProgramImports} imports
 * @returns {boolean}
 */
function hasMatchingDecorator(decorators, expectedNames, imports) {
  const actualNames = new Set(
    (decorators ?? []).map((decorator) => getDecoratorName(decorator, imports)).filter(Boolean),
  );
  return expectedNames.some((name) => actualNames.has(name));
}

/**
 * @param {any} member
 * @param {any} sourceCode
 * @returns {string}
 */
function getPropertyName(member, sourceCode) {
  const key = member.key;
  if (!key) return '<property>';
  if (key.type === 'PrivateIdentifier') return `#${key.name}`;
  if (key.type === 'Identifier' && !member.computed) return key.name;
  if (key.type === 'Literal') return String(key.value);
  return sourceCode.getText(key);
}

/**
 * Resolves the callee of a CallExpression to `{ source, name }`, handling named imports,
 * namespace imports (`ns.fn()`), and optional member calls (`fn.required()` / `ns.fn.required()`).
 * @param {any} callee
 * @param {boolean} allowMemberCall
 * @param {ProgramImports} imports
 * @returns {{ source: string | null, name: string } | null}
 */
function resolveCallee(callee, allowMemberCall, imports) {
  if (!callee) return null;

  if (callee.type === 'Identifier') {
    const binding = imports.named.get(callee.name);
    return binding
      ? { source: binding.source, name: binding.imported }
      : { source: null, name: callee.name };
  }

  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property?.type === 'Identifier'
  ) {
    if (callee.object?.type === 'Identifier') {
      const namespaceSource = imports.namespaces.get(callee.object.name);
      if (namespaceSource !== undefined) {
        return { source: namespaceSource, name: callee.property.name };
      }
      if (allowMemberCall) {
        const binding = imports.named.get(callee.object.name);
        return binding
          ? { source: binding.source, name: binding.imported }
          : { source: null, name: callee.object.name };
      }
    } else if (
      allowMemberCall &&
      callee.object?.type === 'MemberExpression' &&
      !callee.object.computed &&
      callee.object.object?.type === 'Identifier' &&
      callee.object.property?.type === 'Identifier'
    ) {
      const namespaceSource = imports.namespaces.get(callee.object.object.name);
      if (namespaceSource !== undefined) {
        return { source: namespaceSource, name: callee.object.property.name };
      }
    }
  }

  return null;
}

/**
 * @param {any} valueNode
 * @param {any} callMatcher
 * @param {ProgramImports} imports
 * @returns {boolean}
 */
function matchesInitializerCall(valueNode, callMatcher, imports) {
  if (!valueNode) return false;
  const expression = unwrapExpression(valueNode);
  if (!expression || expression.type !== 'CallExpression') return false;

  const resolved = resolveCallee(expression.callee, Boolean(callMatcher.allowMemberCall), imports);
  if (!resolved) return false;

  const expectedNames = toArray(callMatcher.name);
  if (!expectedNames?.includes(resolved.name)) return false;

  const expectedSources = toArray(callMatcher.from);
  if (expectedSources) {
    return resolved.source !== null && expectedSources.includes(resolved.source);
  }

  return true;
}

/**
 * @param {any} member
 * @param {any} classNode
 * @param {CompiledSpec} compiledSpec
 * @param {ProgramImports} imports
 * @param {any} sourceCode
 * @returns {boolean}
 */
function matchesProperty(member, classNode, compiledSpec, imports, sourceCode) {
  const { match } = compiledSpec.spec;

  if (match.static !== undefined && Boolean(member.static) !== match.static) {
    return false;
  }

  if (match.initializerCall) {
    if (!matchesInitializerCall(member.value, match.initializerCall, imports)) {
      return false;
    }
  }

  if (compiledSpec.namePattern !== null) {
    const propertyName = getPropertyName(member, sourceCode);
    if (!compiledSpec.namePattern.test(propertyName)) {
      return false;
    }
  }

  if (match.decorators && !hasMatchingDecorator(member.decorators, match.decorators, imports)) {
    return false;
  }

  if (
    match.classDecorators &&
    !hasMatchingDecorator(classNode?.decorators, match.classDecorators, imports)
  ) {
    return false;
  }

  return true;
}

/**
 * @param {any} member
 * @param {any} modifiers
 * @returns {ModifierEvaluation}
 */
function evaluateModifiers(member, modifiers) {
  /** @type {string[]} */
  const required = [];
  /** @type {string[]} */
  const forbidden = [];
  /** @type {string[] | null} */
  let accessibilityOptions = null;

  if (modifiers.declare !== undefined) {
    const actualDeclare = Boolean(member.declare);
    if (modifiers.declare && !actualDeclare) {
      required.push('declare');
    } else if (!modifiers.declare && actualDeclare) {
      forbidden.push('declare');
    }
  }

  const actualAccessibility = member.accessibility ?? 'none';

  if (modifiers.accessibility !== undefined) {
    const allowed = toArray(modifiers.accessibility) ?? [];
    if (!allowed.includes(actualAccessibility)) {
      if (allowed.length === 1) {
        if (allowed[0] === 'none') {
          forbidden.push(actualAccessibility);
        } else {
          required.push(allowed[0]);
        }
      } else {
        accessibilityOptions = allowed;
      }
    }
  }

  for (const keyword of POST_ACCESSIBILITY_MODIFIERS) {
    const expected = modifiers[keyword];
    if (expected === undefined) continue;
    const actual = Boolean(member[keyword]);
    if (expected && !actual) {
      required.push(keyword);
    } else if (!expected && actual) {
      forbidden.push(keyword);
    }
  }

  return { required, forbidden, accessibilityOptions };
}

/**
 * @param {ModifierEvaluation} evaluation
 * @returns {string}
 */
function formatRequirement(evaluation) {
  /** @type {string[]} */
  const parts = [];

  if (evaluation.accessibilityOptions) {
    const formatted = evaluation.accessibilityOptions
      .map((value) => (value === 'none' ? 'no accessibility modifier' : `"${value}"`))
      .join(' or ');
    parts.push(`use ${formatted}`);
  }

  if (evaluation.required.length > 0) {
    parts.push(`be declared with "${evaluation.required.join(' ')}"`);
  }

  if (evaluation.forbidden.length > 0) {
    parts.push(`not be declared with "${evaluation.forbidden.join(' ')}"`);
  }

  return parts.join(' and ');
}

/**
 * @param {any} member
 * @param {any} modifiers
 * @param {any} sourceCode
 * @returns {import('eslint').Rule.ReportFixer | null}
 */
function buildFixer(member, modifiers, sourceCode) {
  const allowedAccessibility = toArray(modifiers.accessibility);
  const actualAccessibility = member.accessibility ?? 'none';

  let targetAccessibility = actualAccessibility;
  if (allowedAccessibility && !allowedAccessibility.includes(actualAccessibility)) {
    if (allowedAccessibility.length !== 1) {
      return null;
    }
    targetAccessibility = allowedAccessibility[0];
  }

  if (member.key?.type === 'PrivateIdentifier' && targetAccessibility !== 'none') {
    return null;
  }

  const isDeclare = modifiers.declare ?? Boolean(member.declare);
  const isStatic = modifiers.static ?? Boolean(member.static);
  const isAbstract =
    member.type === 'TSAbstractPropertyDefinition' || member.type === 'TSAbstractAccessorProperty';
  const isOverride = modifiers.override ?? Boolean(member.override);
  const isReadonly = modifiers.readonly ?? Boolean(member.readonly);
  const isAccessor =
    member.type === 'AccessorProperty' || member.type === 'TSAbstractAccessorProperty';

  // Skip autofix when the resulting modifier combination is invalid TypeScript syntax.
  if (
    (isReadonly && isAccessor) ||
    (isDeclare && (isOverride || isAccessor || isAbstract || Boolean(member.value))) ||
    (isAbstract && (isStatic || targetAccessibility === 'private'))
  ) {
    return null;
  }

  const lastDecorator =
    member.decorators && member.decorators.length > 0
      ? member.decorators[member.decorators.length - 1]
      : null;

  const firstModifierOrKeyToken = lastDecorator
    ? sourceCode.getTokenAfter(lastDecorator)
    : sourceCode.getFirstToken(member);

  const keyStartToken = member.computed
    ? sourceCode.getTokenBefore(member.key, (/** @type {any} */ token) => token.value === '[')
    : sourceCode.getFirstToken(member.key);

  if (!firstModifierOrKeyToken || !keyStartToken) {
    return null;
  }

  const prefixStart = firstModifierOrKeyToken.range[0];
  const prefixEnd = keyStartToken.range[0];

  if (prefixStart > prefixEnd) {
    return null;
  }

  if (
    prefixStart < prefixEnd &&
    sourceCode.commentsExistBetween(firstModifierOrKeyToken, keyStartToken)
  ) {
    return null;
  }

  /** @type {string[]} */
  const tokens = [];
  if (isDeclare) tokens.push('declare');
  if (targetAccessibility !== 'none') tokens.push(targetAccessibility);
  if (isStatic) tokens.push('static');
  if (isAbstract) tokens.push('abstract');
  if (isOverride) tokens.push('override');
  if (isReadonly) tokens.push('readonly');
  if (isAccessor) tokens.push('accessor');

  const replacement = tokens.length > 0 ? `${tokens.join(' ')} ` : '';

  return (fixer) => fixer.replaceTextRange([prefixStart, prefixEnd], replacement);
}

/** @type {import('eslint').Rule.RuleModule} */
const propertyModifiers = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Enforce consistent TypeScript property modifiers (e.g. private, protected, public, readonly, static, override, declare) on matched class properties.',
    },
    fixable: 'code',
    schema: {
      type: 'array',
      items: RULE_SPEC_SCHEMA,
      minItems: 1,
    },
    messages: {
      invalidModifiers: '{{subject}} "{{name}}" must {{requirement}}.',
    },
  },
  create(context) {
    /** @type {CompiledSpec[]} */
    const compiledSpecs = context.options.map((spec) => ({
      spec,
      namePattern: spec.match.namePattern !== undefined ? new RegExp(spec.match.namePattern) : null,
    }));
    const sourceCode = context.sourceCode;
    /** @type {ProgramImports} */
    let imports = { named: new Map(), namespaces: new Map() };

    /**
     * @param {any} classNode
     */
    function checkClass(classNode) {
      if (classNode.declare) return;

      for (const member of classNode.body?.body ?? []) {
        if (
          member.type !== 'PropertyDefinition' &&
          member.type !== 'TSAbstractPropertyDefinition' &&
          member.type !== 'AccessorProperty' &&
          member.type !== 'TSAbstractAccessorProperty'
        ) {
          continue;
        }

        for (const compiledSpec of compiledSpecs) {
          if (!matchesProperty(member, classNode, compiledSpec, imports, sourceCode)) {
            continue;
          }

          const { spec } = compiledSpec;
          const evaluation = evaluateModifiers(member, spec.modifiers);
          if (
            evaluation.required.length === 0 &&
            evaluation.forbidden.length === 0 &&
            !evaluation.accessibilityOptions
          ) {
            continue;
          }

          const name = getPropertyName(member, sourceCode);
          const subject = spec.description ?? 'Property';
          const requirement = formatRequirement(evaluation);
          const fix = buildFixer(member, spec.modifiers, sourceCode);

          context.report({
            node: member,
            messageId: 'invalidModifiers',
            data: { subject, name, requirement },
            fix,
          });
        }
      }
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

export default propertyModifiers;
