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
 * @returns {Map<string, ImportBinding>}
 */
function collectImports(program) {
  /** @type {Map<string, ImportBinding>} */
  const imports = new Map();
  for (const statement of program.body ?? []) {
    if (statement.type !== 'ImportDeclaration') continue;
    const source = statement.source?.value;
    if (typeof source !== 'string') continue;

    for (const specifier of statement.specifiers ?? []) {
      if (specifier.type !== 'ImportSpecifier') continue;
      const imported =
        specifier.imported?.type === 'Identifier'
          ? specifier.imported.name
          : String(specifier.imported?.value ?? '');
      const local = specifier.local?.name;
      if (imported && local) {
        imports.set(local, { source, imported });
      }
    }
  }
  return imports;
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
 * @returns {string | null}
 */
function getDecoratorName(decorator) {
  const expression = decorator?.expression;
  if (!expression) return null;
  if (expression.type === 'CallExpression' && expression.callee?.type === 'Identifier') {
    return expression.callee.name;
  }
  if (expression.type === 'Identifier') {
    return expression.name;
  }
  return null;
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
 * @param {any} valueNode
 * @param {any} callMatcher
 * @param {Map<string, ImportBinding>} imports
 * @returns {boolean}
 */
function matchesInitializerCall(valueNode, callMatcher, imports) {
  if (!valueNode) return false;
  const expression = unwrapExpression(valueNode);
  if (!expression || expression.type !== 'CallExpression') return false;

  let localName = null;
  if (expression.callee?.type === 'Identifier') {
    localName = expression.callee.name;
  } else if (
    callMatcher.allowMemberCall &&
    expression.callee?.type === 'MemberExpression' &&
    !expression.callee.computed &&
    expression.callee.object?.type === 'Identifier' &&
    expression.callee.property?.type === 'Identifier'
  ) {
    localName = expression.callee.object.name;
  }

  if (!localName) return false;

  const expectedNames = toArray(callMatcher.name);
  const expectedSources = toArray(callMatcher.from);

  if (expectedSources) {
    const binding = imports.get(localName);
    if (!binding) return false;
    return (
      expectedSources.includes(binding.source) &&
      (expectedNames?.includes(binding.imported) ?? false)
    );
  }

  const binding = imports.get(localName);
  const resolvedName = binding ? binding.imported : localName;
  return expectedNames?.includes(resolvedName) ?? false;
}

/**
 * @param {any} member
 * @param {any} classNode
 * @param {any} match
 * @param {RegExp | null} compiledNamePattern
 * @param {Map<string, ImportBinding>} imports
 * @param {any} sourceCode
 * @returns {boolean}
 */
function matchesProperty(member, classNode, match, compiledNamePattern, imports, sourceCode) {
  if (match.static !== undefined && Boolean(member.static) !== match.static) {
    return false;
  }

  if (match.initializerCall) {
    if (!matchesInitializerCall(member.value, match.initializerCall, imports)) {
      return false;
    }
  }

  if (compiledNamePattern !== null) {
    const propertyName = getPropertyName(member, sourceCode);
    if (!compiledNamePattern.test(propertyName)) {
      return false;
    }
  }

  if (match.decorators) {
    const memberDecorators = new Set(
      (member.decorators ?? []).map(getDecoratorName).filter(Boolean),
    );
    if (!match.decorators.some((/** @type {string} */ name) => memberDecorators.has(name))) {
      return false;
    }
  }

  if (match.classDecorators) {
    const classDecoratorNames = new Set(
      (classNode?.decorators ?? []).map(getDecoratorName).filter(Boolean),
    );
    if (
      !match.classDecorators.some((/** @type {string} */ name) => classDecoratorNames.has(name))
    ) {
      return false;
    }
  }

  return true;
}

/**
 * @param {any} member
 * @param {any} modifiers
 * @returns {{ required: string[], forbidden: string[], accessibilityOptions: string[] | null }}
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
 * @param {string[]} required
 * @param {string[]} forbidden
 * @param {string[] | null} accessibilityOptions
 * @returns {string}
 */
function formatRequirement(required, forbidden, accessibilityOptions) {
  /** @type {string[]} */
  const parts = [];

  if (accessibilityOptions) {
    const formatted = accessibilityOptions
      .map((value) => (value === 'none' ? 'no accessibility modifier' : `"${value}"`))
      .join(' or ');
    parts.push(`use ${formatted}`);
  }

  if (required.length > 0) {
    parts.push(`be declared with "${required.join(' ')}"`);
  }

  if (forbidden.length > 0) {
    parts.push(`not be declared with "${forbidden.join(' ')}"`);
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

  const hasInterveningComments = sourceCode
    .getCommentsBefore(keyStartToken)
    .some((/** @type {any} */ comment) => comment.range[0] >= prefixStart);
  if (hasInterveningComments) {
    return null;
  }

  const isDeclare = modifiers.declare ?? Boolean(member.declare);
  const isStatic = modifiers.static ?? Boolean(member.static);
  const isOverride = modifiers.override ?? Boolean(member.override);
  const isAbstract =
    member.type === 'TSAbstractPropertyDefinition' || member.type === 'TSAbstractAccessorProperty';
  const isReadonly = modifiers.readonly ?? Boolean(member.readonly);
  const isAccessor =
    member.type === 'AccessorProperty' || member.type === 'TSAbstractAccessorProperty';

  /** @type {string[]} */
  const tokens = [];
  if (isDeclare) tokens.push('declare');
  if (targetAccessibility !== 'none') tokens.push(targetAccessibility);
  if (isStatic) tokens.push('static');
  if (isOverride) tokens.push('override');
  if (isAbstract) tokens.push('abstract');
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
    const compiledSpecs = context.options.map((spec) => ({
      spec,
      namePattern: spec.match.namePattern !== undefined ? new RegExp(spec.match.namePattern) : null,
    }));
    const sourceCode = context.sourceCode;
    /** @type {Map<string, ImportBinding>} */
    let imports = new Map();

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

        for (const { spec, namePattern } of compiledSpecs) {
          if (!matchesProperty(member, classNode, spec.match, namePattern, imports, sourceCode)) {
            continue;
          }

          const { required, forbidden, accessibilityOptions } = evaluateModifiers(
            member,
            spec.modifiers,
          );
          if (required.length === 0 && forbidden.length === 0 && !accessibilityOptions) {
            continue;
          }

          const name = getPropertyName(member, sourceCode);
          const subject = spec.description ?? 'Property';
          const requirement = formatRequirement(required, forbidden, accessibilityOptions);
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
