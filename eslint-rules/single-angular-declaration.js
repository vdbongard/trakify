// @ts-check

const ANGULAR_FILE_PATTERN =
  /\.(component|service|directive|pipe|guard|interceptor|resolver|module)\.ts$/i;
const TEST_FILE_PATTERN = /\.(spec|test)\.ts$/i;

const ANGULAR_DECORATORS = new Set(['Component', 'Injectable', 'Directive', 'Pipe', 'NgModule']);

const ANGULAR_FUNCTION_TYPES = new Set([
  'CanActivateFn',
  'CanActivateChildFn',
  'CanDeactivateFn',
  'CanMatchFn',
  'HttpInterceptorFn',
  'ResolveFn',
]);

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
 * @param {any} statement
 * @returns {any}
 */
function unwrapExport(statement) {
  if (
    (statement.type === 'ExportNamedDeclaration' ||
      statement.type === 'ExportDefaultDeclaration') &&
    statement.declaration
  ) {
    return statement.declaration;
  }
  return statement;
}

/**
 * @param {any} statement
 * @returns {boolean}
 */
function isExported(statement) {
  return (
    statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
  );
}

/**
 * @param {any} declaration
 * @returns {boolean}
 */
function hasAngularDecorator(declaration) {
  if (!declaration || declaration.type !== 'ClassDeclaration') return false;
  return (declaration.decorators ?? []).some((decorator) =>
    ANGULAR_DECORATORS.has(getDecoratorName(decorator) ?? ''),
  );
}

/**
 * @param {any} typeAnnotation
 * @returns {string | null}
 */
function getTypeReferenceName(typeAnnotation) {
  const typeNode = typeAnnotation?.typeAnnotation;
  if (!typeNode || typeNode.type !== 'TSTypeReference') return null;
  if (typeNode.typeName?.type === 'Identifier') return typeNode.typeName.name;
  return null;
}

/**
 * @param {any} declaration
 * @returns {boolean}
 */
function hasAngularFunctionType(declaration) {
  if (!declaration) return false;
  if (declaration.type === 'VariableDeclaration' && declaration.declarations.length === 1) {
    const typeName = getTypeReferenceName(declaration.declarations[0].id?.typeAnnotation);
    return typeName !== null && ANGULAR_FUNCTION_TYPES.has(typeName);
  }
  return false;
}

/**
 * @param {any} statement
 * @returns {boolean}
 */
function isPrimaryCandidate(statement) {
  if (statement.type === 'ExportAllDeclaration') return false;
  if (statement.type === 'ExportNamedDeclaration' && !statement.declaration) return false;

  const declaration = unwrapExport(statement);
  if (!declaration) return false;

  if (declaration.type === 'ClassDeclaration' || declaration.type === 'FunctionDeclaration') {
    return true;
  }

  if (declaration.type === 'VariableDeclaration' && declaration.declarations.length === 1) {
    const initializer = declaration.declarations[0].init;
    return (
      initializer !== null &&
      initializer !== undefined &&
      (initializer.type === 'ArrowFunctionExpression' || initializer.type === 'FunctionExpression')
    );
  }

  return false;
}

/**
 * @param {any} statement
 * @returns {string}
 */
function describeStatement(statement) {
  if (
    statement.type === 'ExportAllDeclaration' ||
    (statement.type === 'ExportNamedDeclaration' && !statement.declaration)
  ) {
    return 're-export';
  }

  const declaration = unwrapExport(statement);
  switch (declaration?.type) {
    case 'ClassDeclaration':
      return 'class';
    case 'FunctionDeclaration':
      return 'function';
    case 'VariableDeclaration':
      return declaration.kind;
    case 'TSTypeAliasDeclaration':
      return 'type';
    case 'TSInterfaceDeclaration':
      return 'interface';
    case 'TSEnumDeclaration':
      return 'enum';
    case 'TSModuleDeclaration':
      return 'namespace';
    default:
      return 'statement';
  }
}

/** @type {import('eslint').Rule.RuleModule} */
const singleAngularDeclaration = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Enforce a single class or function declaration per Angular artifact file without extra top-level functions, constants, or types.',
    },
    schema: [],
    messages: {
      extraDeclaration:
        'Angular files should only contain a single class or function declaration. Move this {{kind}} to a sibling or shared file.',
    },
  },
  create(context) {
    const filename = context.filename.replaceAll('\\', '/');
    if (TEST_FILE_PATTERN.test(filename)) {
      return {};
    }

    return {
      Program(node) {
        const statements = node.body.filter(
          (statement) =>
            statement.type !== 'ImportDeclaration' && statement.type !== 'EmptyStatement',
        );
        if (statements.length === 0) return;

        const isAngularFile =
          ANGULAR_FILE_PATTERN.test(filename) ||
          statements.some((statement) => {
            const declaration = unwrapExport(statement);
            return hasAngularDecorator(declaration) || hasAngularFunctionType(declaration);
          });

        if (!isAngularFile) return;

        const decoratedStatements = statements.filter((statement) =>
          hasAngularDecorator(unwrapExport(statement)),
        );
        const primaryCandidates = statements.filter(isPrimaryCandidate);

        const primaryStatement =
          decoratedStatements.find(isExported) ??
          decoratedStatements[0] ??
          primaryCandidates.find(isExported) ??
          primaryCandidates[0] ??
          null;

        for (const statement of statements) {
          if (statement === primaryStatement) continue;
          context.report({
            node: statement,
            messageId: 'extraDeclaration',
            data: { kind: describeStatement(statement) },
          });
        }
      },
    };
  },
};

export default singleAngularDeclaration;
