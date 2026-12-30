// @ts-check
import { collectProgramImports, unwrapExpression } from './ast-helpers.js';

const ANGULAR_CORE_SOURCE = '@angular/core';
const TARGET_DECORATORS = new Set(['Component', 'Directive']);
const SIGNAL_INPUT_FUNCTIONS = new Set(['input', 'model']);
const DEFAULT_MAX_INPUTS = 8;

/**
 * @typedef {import('./ast-helpers.js').ProgramImports} ProgramImports
 */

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
    if (resolved.source !== ANGULAR_CORE_SOURCE) continue;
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
    if (resolved.source !== ANGULAR_CORE_SOURCE) continue;
    return true;
  }
  return false;
}

/**
 * @param {any} member
 * @returns {string | null}
 */
function getMemberName(member) {
  const key = member.key;
  if (!key) return null;
  if (key.type === 'Identifier' && !member.computed) return key.name;
  if (key.type === 'Literal') return String(key.value);
  return null;
}

/**
 * Extracts input property names from `@Component({ inputs: [...] })` / `@Directive({ inputs: [...] })`.
 * @param {any} decorator
 * @returns {{ named: Set<string>, anonymousCount: number }}
 */
function collectMetadataInputs(decorator) {
  /** @type {Set<string>} */
  const named = new Set();
  let anonymousCount = 0;

  const expression = decorator?.expression;
  if (!expression || expression.type !== 'CallExpression') return { named, anonymousCount };
  const metadata = unwrapExpression(expression.arguments?.[0]);
  if (!metadata || metadata.type !== 'ObjectExpression') return { named, anonymousCount };

  for (const property of metadata.properties ?? []) {
    if (property.type !== 'Property' || property.computed) continue;
    const keyName =
      property.key?.type === 'Identifier'
        ? property.key.name
        : property.key?.type === 'Literal'
          ? String(property.key.value)
          : null;
    if (keyName !== 'inputs') continue;

    const arrayNode = unwrapExpression(property.value);
    if (!arrayNode || arrayNode.type !== 'ArrayExpression') continue;

    for (const rawElement of arrayNode.elements ?? []) {
      const element = unwrapExpression(rawElement);
      if (!element) continue;
      if (element.type === 'Literal' && typeof element.value === 'string') {
        const propertyName = element.value.split(':')[0]?.trim();
        if (propertyName) named.add(propertyName);
        else anonymousCount += 1;
      } else if (element.type === 'ObjectExpression') {
        const nameProp = (element.properties ?? []).find(
          (/** @type {any} */ entry) =>
            entry.type === 'Property' &&
            !entry.computed &&
            entry.key?.type === 'Identifier' &&
            entry.key.name === 'name',
        );
        const nameValue = unwrapExpression(nameProp?.value);
        if (nameValue?.type === 'Literal' && typeof nameValue.value === 'string') {
          named.add(nameValue.value);
        } else {
          anonymousCount += 1;
        }
      } else {
        anonymousCount += 1;
      }
    }
  }

  return { named, anonymousCount };
}

/**
 * @param {any} classNode
 * @param {any} decorator
 * @param {ProgramImports} imports
 * @returns {number}
 */
function countClassInputs(classNode, decorator, imports) {
  const { named, anonymousCount } = collectMetadataInputs(decorator);
  let unnamedMemberCount = 0;

  for (const member of classNode.body?.body ?? []) {
    if (member.static) continue;

    let isInput = false;
    if (
      member.type === 'PropertyDefinition' ||
      member.type === 'TSAbstractPropertyDefinition' ||
      member.type === 'AccessorProperty' ||
      member.type === 'TSAbstractAccessorProperty'
    ) {
      isInput =
        isSignalInputInitializer(member.value, imports) || hasInputDecorator(member, imports);
    } else if (
      member.type === 'MethodDefinition' &&
      (member.kind === 'set' || member.kind === 'get')
    ) {
      isInput = hasInputDecorator(member, imports);
    }

    if (!isInput) continue;
    const memberName = getMemberName(member);
    if (memberName) {
      named.add(memberName);
    } else {
      unnamedMemberCount += 1;
    }
  }

  return named.size + anonymousCount + unnamedMemberCount;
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
        imports = collectProgramImports(node);
      },
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
    };
  },
};

export default maxInputs;
