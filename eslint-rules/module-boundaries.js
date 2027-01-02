// @ts-check
import path from 'node:path';

const APP_PREFIX = 'src/app/';
const CORE_PREFIX = 'src/app/core/';
const SHARED_PREFIX = 'src/app/shared/';
const SHARED_MOCKS_PREFIX = 'src/app/shared/mocks/';
const FEATURES_PREFIX = 'src/app/features/';
const TYPES_PREFIX = 'src/types/';
const SPEC_FILE_PATTERN = /\.(spec|test)\.ts$/i;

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
  const normalized = normalizePosix(filename);
  if (workingDirectory) {
    const relative = normalizePosix(path.relative(workingDirectory, filename));
    if (relative.startsWith('src/')) return relative;
  }
  const srcIndex = normalized.lastIndexOf('/src/');
  if (srcIndex !== -1) return normalized.slice(srcIndex + 1);
  if (normalized.startsWith('src/')) return normalized;
  return null;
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
  } else if (specifier.startsWith('@core/')) {
    rawPath = `${CORE_PREFIX}${specifier.slice('@core/'.length)}`;
  } else if (specifier.startsWith('@shared/')) {
    rawPath = `${SHARED_PREFIX}${specifier.slice('@shared/'.length)}`;
  } else if (specifier.startsWith('@type/')) {
    rawPath = `${TYPES_PREFIX}${specifier.slice('@type/'.length)}`;
  } else if (specifier.startsWith('.')) {
    const importerDirectory = path.posix.dirname(importerSrcPath);
    rawPath = path.posix.join(importerDirectory, specifier);
  } else {
    return null;
  }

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
    const feature = slashIndex === -1 ? rest : rest.slice(0, slashIndex);
    return { layer: 'feature', feature };
  }
  return { layer: 'other' };
}

/**
 * @param {string} importerSrcPath
 * @param {string} targetSrcPath
 * @returns {{ messageId: string, data: Record<string, string> } | null}
 */
function checkBoundary(importerSrcPath, targetSrcPath) {
  const isSpecFile = SPEC_FILE_PATTERN.test(importerSrcPath);
  const source = classifyLayer(importerSrcPath);
  const target = classifyLayer(targetSrcPath);

  if (source.layer === 'other') return null;

  if (source.layer === 'types') {
    if (target.layer === 'types' || target.layer === 'core') return null;
    return {
      messageId: 'typesInvalidImport',
      data: { targetPath: targetSrcPath },
    };
  }

  if (source.layer === 'core') {
    if (target.layer === 'core' || target.layer === 'types') return null;
    if (isSpecFile && targetSrcPath.startsWith(SHARED_MOCKS_PREFIX)) return null;
    if (target.layer === 'feature') {
      return {
        messageId: 'coreImportsFeature',
        data: { targetFeature: target.feature ?? '' },
      };
    }
    if (target.layer === 'shared') {
      return { messageId: 'coreImportsShared', data: {} };
    }
    if (targetSrcPath.startsWith(APP_PREFIX)) {
      return {
        messageId: 'layerImportsAppRoot',
        data: { sourceLayer: 'core/', targetPath: targetSrcPath },
      };
    }
    return null;
  }

  if (source.layer === 'shared') {
    if (target.layer === 'core' || target.layer === 'shared' || target.layer === 'types') {
      return null;
    }
    if (target.layer === 'feature') {
      return {
        messageId: 'sharedImportsFeature',
        data: { targetFeature: target.feature ?? '' },
      };
    }
    if (targetSrcPath.startsWith(APP_PREFIX)) {
      return {
        messageId: 'layerImportsAppRoot',
        data: { sourceLayer: 'shared/', targetPath: targetSrcPath },
      };
    }
    return null;
  }

  // source.layer === 'feature'
  if (target.layer === 'core' || target.layer === 'shared' || target.layer === 'types') {
    return null;
  }
  if (target.layer === 'feature') {
    if (source.feature === target.feature) return null;
    return {
      messageId: 'crossFeatureImport',
      data: {
        sourceFeature: source.feature ?? '',
        targetFeature: target.feature ?? '',
      },
    };
  }
  if (targetSrcPath.startsWith(APP_PREFIX)) {
    return {
      messageId: 'layerImportsAppRoot',
      data: { sourceLayer: `features/${source.feature ?? ''}/`, targetPath: targetSrcPath },
    };
  }
  return null;
}

/**
 * Extracts a static string value from a Literal or zero-expression TemplateLiteral node.
 * @param {any} node
 * @returns {string | null}
 */
function getStaticString(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (
    node.type === 'TemplateLiteral' &&
    node.expressions?.length === 0 &&
    node.quasis?.length === 1
  ) {
    return node.quasis[0].value?.cooked ?? null;
  }
  return null;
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
        'Feature "{{sourceFeature}}" must not import from feature "{{targetFeature}}". Features may only import from core/, shared/, or themselves.',
      sharedImportsFeature:
        'Code in shared/ must not import from feature "{{targetFeature}}". Move shared code into core/ or shared/.',
      coreImportsFeature: 'Code in core/ must not import from feature "{{targetFeature}}".',
      coreImportsShared:
        'Code in core/ must not import from shared/. Core may only depend on core/ and external packages.',
      typesInvalidImport:
        'Code in src/types/ must not import "{{targetPath}}". Types may only depend on src/types/ and core/.',
      layerImportsAppRoot:
        'Code in {{sourceLayer}} must not import app-root or dev module "{{targetPath}}".',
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
