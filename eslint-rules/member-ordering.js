// @ts-check

const IGNORED_FILE_PATTERN = /\.(spec|test|d)\.ts$/i;

const ANGULAR_CLASS_DECORATORS = new Set([
  'Component',
  'Directive',
  'Injectable',
  'Pipe',
  'NgModule',
]);

const ANGULAR_CORE_SOURCES = new Set(['@angular/core']);
const RXJS_INTEROP_SOURCES = new Set(['@angular/core/rxjs-interop']);
const SIGNAL_FORMS_SOURCES = new Set(['@angular/forms/signals']);
const TANSTACK_QUERY_SOURCES = new Set(['@tanstack/angular-query']);

const ANGULAR_CORE_CALL_TIERS = new Map([
  ['input', 'input'],
  ['model', 'model'],
  ['output', 'output'],
  ['inject', 'inject'],
  ['viewChild', 'view-query'],
  ['viewChildren', 'view-query'],
  ['contentChild', 'content-query'],
  ['contentChildren', 'content-query'],
  ['signal', 'state'],
  ['computed', 'derived'],
  ['linkedSignal', 'derived'],
  ['effect', 'effect'],
  ['afterRenderEffect', 'effect'],
]);

const RXJS_INTEROP_CALL_TIERS = new Map([
  ['outputFromObservable', 'output'],
  ['toSignal', 'state'],
  ['toObservable', 'derived'],
  ['outputToObservable', 'derived'],
]);

const LOCAL_STORAGE_SIGNAL_HELPERS = new Set([
  'createLocalStorageArraySignal',
  'createLocalStorageObjectSignal',
]);

const LIFECYCLE_HOOKS = [
  'ngOnChanges',
  'ngOnInit',
  'ngDoCheck',
  'ngAfterContentInit',
  'ngAfterContentChecked',
  'ngAfterViewInit',
  'ngAfterViewChecked',
  'ngOnDestroy',
];

const LIFECYCLE_HOOK_SET = new Set(LIFECYCLE_HOOKS);

const ANGULAR_ORDER = [
  'index-signature',
  'public-static-field',
  'protected-static-field',
  'private-static-field',
  'input',
  'model',
  'output',
  'inject',
  'view-query',
  'content-query',
  'query',
  'state',
  'derived',
  'public-instance-field',
  'protected-instance-field',
  'private-instance-field',
  'effect',
  'constructor',
  ...LIFECYCLE_HOOKS,
  'public-accessor',
  'protected-accessor',
  'private-accessor',
  'public-static-method',
  'protected-static-method',
  'private-static-method',
  'public-instance-method',
  'protected-instance-method',
  'private-instance-method',
];

const PLAIN_ORDER = [
  'index-signature',
  'public-static-field',
  'protected-static-field',
  'private-static-field',
  'public-instance-field',
  'protected-instance-field',
  'private-instance-field',
  'constructor',
  'public-accessor',
  'protected-accessor',
  'private-accessor',
  'public-static-method',
  'protected-static-method',
  'private-static-method',
  'public-instance-method',
  'protected-instance-method',
  'private-instance-method',
];

const ANGULAR_RANKS = new Map(ANGULAR_ORDER.map((key, index) => [key, index]));
const PLAIN_RANKS = new Map(PLAIN_ORDER.map((key, index) => [key, index]));

const LABELS = new Map([
  ['index-signature', 'index signature'],
  ['public-static-field', 'public static field'],
  ['protected-static-field', 'protected static field'],
  ['private-static-field', 'private static field'],
  ['input', 'input()'],
  ['model', 'model()'],
  ['output', 'output()'],
  ['inject', 'inject()'],
  ['view-query', 'viewChild()/viewChildren()'],
  ['content-query', 'contentChild()/contentChildren()'],
  ['query', 'TanStack Query field'],
  ['state', 'reactive state field'],
  ['derived', 'derived signal field'],
  ['public-instance-field', 'public instance field'],
  ['protected-instance-field', 'protected instance field'],
  ['private-instance-field', 'private instance field'],
  ['effect', 'effect()/afterRenderEffect()'],
  ['constructor', 'constructor'],
  ['public-accessor', 'public getter/setter'],
  ['protected-accessor', 'protected getter/setter'],
  ['private-accessor', 'private getter/setter'],
  ['public-static-method', 'public static method'],
  ['protected-static-method', 'protected static method'],
  ['private-static-method', 'private static method'],
  ['public-instance-method', 'public method'],
  ['protected-instance-method', 'protected method'],
  ['private-instance-method', 'private method'],
  ...LIFECYCLE_HOOKS.map(
    (hook) => /** @type {[string, string]} */ ([hook, `lifecycle hook (${hook})`]),
  ),
]);

/**
 * @typedef {{ source: string, imported: string }} ImportBinding
 */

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
 * @param {any} decorator
 * @param {Map<string, ImportBinding>} imports
 * @returns {string | null}
 */
function getDecoratorImportedName(decorator, imports) {
  const expression = decorator?.expression;
  if (!expression) return null;
  let localName = null;
  if (expression.type === 'CallExpression' && expression.callee?.type === 'Identifier') {
    localName = expression.callee.name;
  } else if (expression.type === 'Identifier') {
    localName = expression.name;
  }
  if (!localName) return null;

  const binding = imports.get(localName);
  if (binding) {
    return ANGULAR_CORE_SOURCES.has(binding.source) ? binding.imported : null;
  }
  return localName;
}

/**
 * @param {any} classNode
 * @param {Map<string, ImportBinding>} imports
 * @returns {boolean}
 */
function isAngularClass(classNode, imports) {
  return (classNode.decorators ?? []).some((decorator) => {
    const name = getDecoratorImportedName(decorator, imports);
    return name !== null && ANGULAR_CLASS_DECORATORS.has(name);
  });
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
 * @param {any} valueNode
 * @param {Map<string, ImportBinding>} imports
 * @returns {string | null}
 */
function classifyAngularFieldInitializer(valueNode, imports) {
  const expression = unwrapExpression(valueNode);
  if (!expression || expression.type !== 'CallExpression') return null;

  let localName = null;
  if (expression.callee?.type === 'Identifier') {
    localName = expression.callee.name;
  } else if (
    expression.callee?.type === 'MemberExpression' &&
    !expression.callee.computed &&
    expression.callee.object?.type === 'Identifier' &&
    expression.callee.property?.type === 'Identifier'
  ) {
    // Handles input.required(), model.required(), viewChild.required(), contentChild.required().
    localName = expression.callee.object.name;
  }

  if (!localName) return null;

  const binding = imports.get(localName);
  if (!binding) return null;

  const { source, imported } = binding;

  if (ANGULAR_CORE_SOURCES.has(source)) {
    return ANGULAR_CORE_CALL_TIERS.get(imported) ?? null;
  }

  if (RXJS_INTEROP_SOURCES.has(source)) {
    return RXJS_INTEROP_CALL_TIERS.get(imported) ?? null;
  }

  if (SIGNAL_FORMS_SOURCES.has(source) && imported === 'form') {
    return 'state';
  }

  if (TANSTACK_QUERY_SOURCES.has(source) && imported.startsWith('inject')) {
    return 'query';
  }

  if (
    (source === '@helper/localStorageSignal' || source.endsWith('/localStorageSignal')) &&
    LOCAL_STORAGE_SIGNAL_HELPERS.has(imported)
  ) {
    return 'state';
  }

  return null;
}

/**
 * @param {any} member
 * @returns {'public' | 'protected' | 'private'}
 */
function getVisibility(member) {
  if (member.key?.type === 'PrivateIdentifier') {
    return 'private';
  }
  if (member.accessibility === 'private' || member.accessibility === 'protected') {
    return member.accessibility;
  }
  return 'public';
}

/**
 * @param {any} member
 * @param {any} sourceCode
 * @returns {string}
 */
function getMemberName(member, sourceCode) {
  if (member.type === 'MethodDefinition' && member.kind === 'constructor') {
    return 'constructor';
  }
  if (member.type === 'TSIndexSignature') {
    return '[index]';
  }
  const key = member.key;
  if (!key) return '<member>';
  if (key.type === 'PrivateIdentifier') return `#${key.name}`;
  if (key.type === 'Identifier' && !member.computed) return key.name;
  if (key.type === 'Literal') return String(key.value);
  return sourceCode.getText(key);
}

/**
 * @param {any} member
 * @param {boolean} isAngular
 * @param {Map<string, ImportBinding>} imports
 * @returns {string | null}
 */
function classifyMember(member, isAngular, imports) {
  if (member.type === 'StaticBlock') {
    return null;
  }

  if (member.type === 'TSIndexSignature') {
    return 'index-signature';
  }

  const visibility = getVisibility(member);
  const scope = member.static ? 'static' : 'instance';

  if (
    member.type === 'PropertyDefinition' ||
    member.type === 'TSAbstractPropertyDefinition' ||
    member.type === 'AccessorProperty' ||
    member.type === 'TSAbstractAccessorProperty'
  ) {
    if (isAngular && !member.static && member.value) {
      const semanticTier = classifyAngularFieldInitializer(member.value, imports);
      if (semanticTier) return semanticTier;
    }
    return `${visibility}-${scope}-field`;
  }

  if (member.type === 'MethodDefinition' || member.type === 'TSAbstractMethodDefinition') {
    if (member.kind === 'constructor') {
      return 'constructor';
    }
    if (member.kind === 'get' || member.kind === 'set') {
      return `${visibility}-accessor`;
    }
    if (
      isAngular &&
      !member.static &&
      !member.computed &&
      member.key?.type === 'Identifier' &&
      LIFECYCLE_HOOK_SET.has(member.key.name)
    ) {
      return member.key.name;
    }
    return `${visibility}-${scope}-method`;
  }

  return null;
}

/**
 * @param {string} category
 * @returns {string}
 */
function labelFor(category) {
  return LABELS.get(category) ?? category;
}

/** @type {import('eslint').Rule.RuleModule} */
const memberOrdering = {
  meta: {
    type: 'layout',
    docs: {
      description:
        'Enforce consistent member ordering for Angular decorated classes and plain TypeScript classes.',
    },
    schema: [],
    messages: {
      wrongOrder:
        'Member "{{name}}" ({{actual}}) should be placed before "{{previousName}}" ({{previous}}).',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/');
    if (IGNORED_FILE_PATTERN.test(filename)) {
      return {};
    }

    const sourceCode = context.sourceCode;
    /** @type {Map<string, ImportBinding>} */
    let imports = new Map();

    /**
     * @param {any} classNode
     */
    function checkClass(classNode) {
      if (classNode.declare) return;

      const isAngular = isAngularClass(classNode, imports);
      const ranks = isAngular ? ANGULAR_RANKS : PLAIN_RANKS;

      /** @type {Array<{ node: any, name: string, category: string, rank: number }>} */
      const seen = [];
      let maxRank = -1;

      for (const member of classNode.body?.body ?? []) {
        const category = classifyMember(member, isAngular, imports);
        if (!category) continue;
        const rank = ranks.get(category);
        if (rank === undefined) continue;

        const name = getMemberName(member, sourceCode);

        if (rank < maxRank) {
          const anchor = seen.find((prev) => prev.rank > rank);
          if (anchor) {
            context.report({
              node: member,
              messageId: 'wrongOrder',
              data: {
                name,
                actual: labelFor(category),
                previousName: anchor.name,
                previous: labelFor(anchor.category),
              },
            });
          }
        } else {
          maxRank = rank;
        }

        seen.push({ node: member, name, category, rank });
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

export default memberOrdering;
