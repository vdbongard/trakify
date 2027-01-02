// @ts-check
import path from 'node:path';

const CORE_PREFIX = 'src/app/core/';
const SHARED_PREFIX = 'src/app/shared/';
const SHARED_MOCKS_PREFIX = 'src/app/shared/mocks/';
const FEATURES_PREFIX = 'src/app/features/';
const TYPES_PREFIX = 'src/types/';
const SPEC_FILE_PATTERN = /\.(spec|test)\.ts$/i;

const ALIAS_PREFIXES = [
  ['@core/', CORE_PREFIX],
  ['@shared/', SHARED_PREFIX],
  ['@type/', TYPES_PREFIX],
];

const ALLOWED_TARGET_LAYERS = {
  types: new Set(['types', 'core']),
  core: new Set(['core', 'types']),
  shared: new Set(['core', 'shared', 'types']),
  feature: new Set(['core', 'shared', 'types']),
};

/**
 * @param {string} filePath
 * @returns {string}
 */
function normalizePosix(filePath) {
  return filePath.replace(/\\/g, '/');
}

/**
 * Extracts the repo-relative path starting at `src/`.
 * @param {string} filename
 * @param {string} workingDirectory
 * @returns {string | null}
 */
function toRepoSrcPath(filename, workingDirectory) {
  if (workingDirectory) {
    const relative = normalizePosix(path.relative(workingDirectory, filename));
    if (relative.startsWith('src/')) return relative;
  }
  const normalized = normalizePosix(filename);
  const srcIndex = normalized.lastIndexOf('/src/');
  if (srcIndex !== -1) return normalized.slice(srcIndex + 1);
  return normalized.startsWith('src/') ? normalized : null;
}

/**
 * Resolves an import specifier (path alias or relative path) to a normalized `src/...` path.
 * Returns `null` for external packages or imports outside `src/`.
 * @param {string} importerSrcPath
 * @param {string} specifier
 * @returns {string | null}
 */
function resolveTargetSrcPath(importerSrcPath, specifier) {
  let rawPath = null;
  if (specifier === '@constants') {
    rawPath = 'src/app/core/config/constants';
  } else if (specifier.startsWith('.')) {
    rawPath = path.posix.join(path.posix.dirname(importerSrcPath), specifier);
  } else {
    for (const [aliasPrefix, targetPrefix] of ALIAS_PREFIXES) {
      if (specifier.startsWith(aliasPrefix)) {
        rawPath = `${targetPrefix}${specifier.slice(aliasPrefix.length)}`;
        break;
      }
    }
  }

  if (!rawPath) return null;
  const normalized = path.posix.normalize(rawPath);
  return normalized.startsWith('src/') ? normalized : null;
}

/**
 * @param {string} srcPath
 * @returns {{ layer: 'core' | 'shared' | 'feature' | 'types' | 'other', feature?: string }}
 */
function classifyLayer(srcPath) {
  if (srcPath.startsWith(CORE_PREFIX)) return { layer: 'core' };
  if (srcPath.startsWith(SHARED_PREFIX)) return { layer: 'shared' };
  if (srcPath.startsWith(TYPES_PREFIX)) return { layer: 'types' };
  if (srcPath.startsWith(FEATURES_PREFIX)) {
    const rest = srcPath.slice(FEATURES_PREFIX.length);
    const slashIndex = rest.indexOf('/');
    return {
      layer: 'feature',
      feature: slashIndex === -1 ? rest : rest.slice(0, slashIndex),
    };
  }
  return { layer: 'other' };
}

/**
 * @param {{ layer: 'core' | 'shared' | 'feature' | 'types' | 'other', feature?: string }} source
 * @returns {string}
 */
function formatSourceLayer(source) {
  return source.layer === 'feature' ? `features/${source.feature ?? ''}/` : `${source.layer}/`;
}

/**
 * @param {{ layer: 'core' | 'shared' | 'feature' | 'types' | 'other', feature?: string }} source
 * @param {{ layer: 'core' | 'shared' | 'feature' | 'types' | 'other', feature?: string }} target
 * @param {string} targetSrcPath
 * @returns {{ messageId: string, data: Record<string, string> }}
 */
function buildViolation(source, target, targetSrcPath) {
  if (source.layer === 'types') {
    return { messageId: 'typesInvalidImport', data: { targetPath: targetSrcPath } };
  }
  if (target.layer === 'other') {
    return {
      messageId: 'layerImportsAppRoot',
      data: { sourceLayer: formatSourceLayer(source), targetPath: targetSrcPath },
    };
  }
  if (source.layer === 'feature') {
    return {
      messageId: 'crossFeatureImport',
      data: { sourceFeature: source.feature ?? '', targetFeature: target.feature ?? '' },
    };
  }
  if (source.layer === 'shared') {
    return { messageId: 'sharedImportsFeature', data: { targetFeature: target.feature ?? '' } };
  }
  if (target.layer === 'feature') {
    return { messageId: 'coreImportsFeature', data: { targetFeature: target.feature ?? '' } };
  }
  return { messageId: 'coreImportsShared', data: {} };
}

/**
 * @param {string} importerSrcPath
 * @param {string} targetSrcPath
 * @returns {{ messageId: string, data: Record<string, string> } | null}
 */
function checkBoundary(importerSrcPath, targetSrcPath) {
  const source = classifyLayer(importerSrcPath);
  if (source.layer === 'other') return null;

  const target = classifyLayer(targetSrcPath);
  if (ALLOWED_TARGET_LAYERS[source.layer].has(target.layer)) return null;

  if (
    source.layer === 'feature' &&
    target.layer === 'feature' &&
    source.feature === target.feature
  ) {
    return null;
  }

  if (
    source.layer === 'core' &&
    SPEC_FILE_PATTERN.test(importerSrcPath) &&
    targetSrcPath.startsWith(SHARED_MOCKS_PREFIX)
  ) {
    return null;
  }

  return buildViolation(source, target, targetSrcPath);
}

/**
 * Extracts a static string value from a Literal or zero-expression TemplateLiteral node.
 * @param {any} node
 * @returns {string | null}
 */
function getStaticString(node) {
  if (!node) return null;
  if (node.type === 'Literal') {
    return typeof node.value === 'string' ? node.value : null;
  }
  if (node.type !== 'TemplateLiteral') return null;
  const isStaticTemplate = node.expressions?.length === 0 && node.quasis?.length === 1;
  return isStaticTemplate ? (node.quasis[0].value?.cooked ?? null) : null;
}

/** @type {import('eslint').Rule.RuleModule} */
const moduleBoundaries = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Enforce architectural module boundaries between core/, shared/, features/, and types/.',
    },
    schema: [],
    messages: {
      crossFeatureImport:
        'Feature "{{sourceFeature}}" must not import from feature "{{targetFeature}}". Features may only import from core/, shared/, @type/*, or themselves.',
      sharedImportsFeature:
        'Code in shared/ must not import from feature "{{targetFeature}}". Move shared code into core/ or shared/.',
      coreImportsFeature: 'Code in core/ must not import from feature "{{targetFeature}}".',
      coreImportsShared:
        'Code in core/ must not import from shared/. Core may only depend on core/, @type/*, and external packages (plus @shared/mocks/* in *.spec.ts).',
      typesInvalidImport:
        'Code in src/types/ must not import "{{targetPath}}". Types may only depend on src/types/ and core/.',
      layerImportsAppRoot:
        'Code in {{sourceLayer}} must not import root or dev module "{{targetPath}}".',
    },
  },
  create(context) {
    const importerSrcPath = toRepoSrcPath(context.filename, context.cwd);
    if (!importerSrcPath) return {};

    /**
     * @param {any} node
     * @param {string | null} specifier
     */
    function verifySpecifier(node, specifier) {
      if (!specifier) return;
      const targetSrcPath = resolveTargetSrcPath(importerSrcPath, specifier);
      if (!targetSrcPath) return;

      const violation = checkBoundary(importerSrcPath, targetSrcPath);
      if (violation) {
        context.report({
          node,
          messageId: violation.messageId,
          data: violation.data,
        });
      }
    }

    return {
      ImportDeclaration(node) {
        verifySpecifier(node.source, getStaticString(node.source));
      },
      ExportNamedDeclaration(node) {
        if (node.source) verifySpecifier(node.source, getStaticString(node.source));
      },
      ExportAllDeclaration(node) {
        verifySpecifier(node.source, getStaticString(node.source));
      },
      ImportExpression(node) {
        verifySpecifier(node.source, getStaticString(node.source));
      },
      TSImportType(node) {
        const argument = node.argument;
        const literal = argument?.type === 'TSLiteralType' ? argument.literal : argument;
        verifySpecifier(node, getStaticString(literal));
      },
      TSImportEqualsDeclaration(node) {
        if (node.moduleReference?.type === 'TSExternalModuleReference') {
          verifySpecifier(
            node.moduleReference.expression,
            getStaticString(node.moduleReference.expression),
          );
        }
      },
      CallExpression(node) {
        if (
          node.callee?.type === 'Identifier' &&
          node.callee.name === 'require' &&
          node.arguments?.length === 1
        ) {
          verifySpecifier(node.arguments[0], getStaticString(node.arguments[0]));
        }
      },
    };
  },
};

export default moduleBoundaries;
