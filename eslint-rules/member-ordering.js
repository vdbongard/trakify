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
 * @param {any} pattern
 * @param {Set<string>} out
 */
function collectPatternNames(pattern, out) {
  if (!pattern) return;
  switch (pattern.type) {
    case 'Identifier':
      out.add(pattern.name);
      return;
    case 'AssignmentPattern':
      collectPatternNames(pattern.left, out);
      return;
    case 'RestElement':
      collectPatternNames(pattern.argument, out);
      return;
    case 'ArrayPattern':
      for (const element of pattern.elements ?? []) {
        collectPatternNames(element, out);
      }
      return;
    case 'ObjectPattern':
      for (const property of pattern.properties ?? []) {
        collectPatternNames(
          property.type === 'RestElement' ? property.argument : property.value,
          out,
        );
      }
      return;
  }
}

/**
 * @param {any} statement
 * @returns {string[]}
 */
function getDeclaredNames(statement) {
  /** @type {Set<string>} */
  const names = new Set();
  const target =
    statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
      ? statement.declaration
      : statement;
  if (!target) return [];

  if (target.type === 'VariableDeclaration') {
    for (const declarator of target.declarations ?? []) {
      collectPatternNames(declarator.id, names);
    }
  } else if (target.id?.type === 'Identifier') {
    names.add(target.id.name);
  }
  return [...names];
}

const DEFERRED_SCOPE_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'StaticBlock',
  'TSTypeAnnotation',
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
  'TSTypeParameterInstantiation',
  'TSTypeParameterDeclaration',
  'TSTypeQuery',
  'TSTypeReference',
]);

/**
 * Collects identifier names evaluated eagerly at module initialization time.
 * @param {any} node
 * @param {Set<string>} out
 */
function collectEagerIdentifiers(node, out) {
  if (!node || typeof node !== 'object') return;
  if (DEFERRED_SCOPE_TYPES.has(node.type)) return;

  if (node.type === 'Identifier') {
    out.add(node.name);
    return;
  }

  if (node.type === 'MemberExpression') {
    collectEagerIdentifiers(node.object, out);
    if (node.computed) collectEagerIdentifiers(node.property, out);
    return;
  }

  if (node.type === 'Property') {
    if (node.computed) collectEagerIdentifiers(node.key, out);
    collectEagerIdentifiers(node.value, out);
    return;
  }

  if (node.type === 'VariableDeclarator') {
    collectEagerIdentifiers(node.init, out);
    return;
  }

  if (node.type === 'MethodDefinition') {
    if (node.computed) collectEagerIdentifiers(node.key, out);
    for (const decorator of node.decorators ?? []) {
      collectEagerIdentifiers(decorator, out);
    }
    return;
  }

  if (node.type === 'PropertyDefinition' || node.type === 'AccessorProperty') {
    if (node.computed) collectEagerIdentifiers(node.key, out);
    for (const decorator of node.decorators ?? []) {
      collectEagerIdentifiers(decorator, out);
    }
    if (node.static) collectEagerIdentifiers(node.value, out);
    return;
  }

  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'range' || key === 'loc' || key === 'tokens') continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        collectEagerIdentifiers(item, out);
      }
    } else if (value && typeof value === 'object' && typeof value.type === 'string') {
      collectEagerIdentifiers(value, out);
    }
  }
}

const UPPER_CASE_CONSTANT_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/**
 * @param {any} statement
 * @returns {boolean}
 */
function isUpperCaseConstDeclaration(statement) {
  const target = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
  if (!target || target.type !== 'VariableDeclaration' || target.kind !== 'const') return false;
  const declarators = target.declarations ?? [];
  return (
    declarators.length > 0 &&
    declarators.every(
      (declarator) =>
        declarator.id?.type === 'Identifier' &&
        UPPER_CASE_CONSTANT_PATTERN.test(declarator.id.name),
    )
  );
}

/**
 * @param {any} statement
 * @returns {boolean}
 */
function isExportStatement(statement) {
  return (
    statement.type === 'ExportNamedDeclaration' ||
    statement.type === 'ExportDefaultDeclaration' ||
    statement.type === 'ExportAllDeclaration'
  );
}

/**
 * @param {any} statement
 * @returns {boolean}
 */
function isPrivateDeclaration(statement) {
  if (statement.declare) return false;
  return (
    statement.type === 'FunctionDeclaration' ||
    statement.type === 'ClassDeclaration' ||
    statement.type === 'VariableDeclaration' ||
    statement.type === 'TSInterfaceDeclaration' ||
    statement.type === 'TSTypeAliasDeclaration' ||
    statement.type === 'TSEnumDeclaration'
  );
}

/**
 * @param {any} statement
 * @returns {boolean}
 */
function isTdzDeclaration(statement) {
  return (
    statement.type === 'VariableDeclaration' ||
    statement.type === 'ClassDeclaration' ||
    statement.type === 'TSEnumDeclaration'
  );
}

/**
 * @param {any} statement
 * @returns {string}
 */
function describeTopLevelStatement(statement) {
  const names = getDeclaredNames(statement);
  if (names.length > 0) return names[0];
  if (statement.type === 'ExportNamedDeclaration' && statement.specifiers?.length > 0) {
    const first = statement.specifiers[0];
    if (first.exported?.type === 'Identifier') return first.exported.name;
  }
  if (statement.type === 'ExportDefaultDeclaration') return 'default export';
  return 'export';
}

/**
 * @param {any[]} body
 * @returns {Set<number>}
 */
function findEagerlyRequiredPrivateIndices(body) {
  /** @type {Set<string>} */
  const requiredNames = new Set();
  /** @type {Set<number>} */
  const requiredIndices = new Set();

  for (let i = body.length - 1; i >= 0; i--) {
    const statement = body[i];
    if (isExportStatement(statement)) {
      collectEagerIdentifiers(statement, requiredNames);
      if (statement.type === 'ExportNamedDeclaration' && !statement.declaration) {
        for (const specifier of statement.specifiers ?? []) {
          if (specifier.local?.type === 'Identifier') {
            requiredNames.add(specifier.local.name);
          }
        }
      }
    } else if (isTdzDeclaration(statement)) {
      const names = getDeclaredNames(statement);
      if (names.some((name) => requiredNames.has(name))) {
        requiredIndices.add(i);
        collectEagerIdentifiers(statement, requiredNames);
      }
    }
  }

  return requiredIndices;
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
      exportAfterPrivate:
        'Exported declaration "{{name}}" should be placed before non-exported declaration "{{previousName}}".',
      constantNotAtTop:
        'Constant "{{name}}" should be placed at the top of the file before "{{previousName}}".',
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

    /**
     * @param {any} programNode
     */
    function checkTopLevelExports(programNode) {
      const body = programNode.body ?? [];
      const eagerlyRequired = findEagerlyRequiredPrivateIndices(body);
      /** @type {{ name: string } | null} */
      let firstNonConstant = null;
      /** @type {{ name: string } | null} */
      let firstPrivate = null;

      for (let i = 0; i < body.length; i++) {
        const statement = body[i];
        const isExport = isExportStatement(statement);
        const isUpperConst = isUpperCaseConstDeclaration(statement);

        if (!isExport && isUpperConst) {
          if (firstNonConstant) {
            context.report({
              node: statement,
              messageId: 'constantNotAtTop',
              data: {
                name: describeTopLevelStatement(statement),
                previousName: firstNonConstant.name,
              },
            });
          }
          continue;
        }

        if (isPrivateDeclaration(statement) && !eagerlyRequired.has(i)) {
          const entry = { name: describeTopLevelStatement(statement) };
          if (!firstNonConstant) firstNonConstant = entry;
          if (!firstPrivate) firstPrivate = entry;
          continue;
        }

        if (isExport) {
          if (firstPrivate) {
            context.report({
              node: statement,
              messageId: 'exportAfterPrivate',
              data: {
                name: describeTopLevelStatement(statement),
                previousName: firstPrivate.name,
              },
            });
          }
          if (!isUpperConst && !firstNonConstant) {
            firstNonConstant = { name: describeTopLevelStatement(statement) };
          }
        }
      }
    }

    return {
      Program(node) {
        imports = collectImports(node);
        checkTopLevelExports(node);
      },
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
    };
  },
};

export default memberOrdering;
