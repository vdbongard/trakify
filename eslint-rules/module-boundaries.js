// @ts-check
import path from 'node:path';

const APP_PREFIX = 'src/app/';
const CORE_PREFIX = 'src/app/core/';
const SHARED_PREFIX = 'src/app/shared/';
const SHARED_MOCKS_PREFIX = 'src/app/shared/mocks/';
const FEATURES_PREFIX = 'src/app/features/';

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
 * @returns {string | null}
 */
function toRepoSrcPath(filename) {
  const normalized = normalizePosix(filename);
  const srcIndex = normalized.lastIndexOf('/src/');
  if (srcIndex !== -1) return normalized.slice(srcIndex + 1);
  if (normalized.startsWith('src/')) return normalized;
  return null;
}

/**
 * Resolves an import specifier (path alias or relative path) to a repo-relative `src/...` path.
 * Returns `null` for external packages or imports outside `src/`.
 * @param {string} importerSrcPath
 * @param {string} specifier
 * @returns {string | null}
 */
function resolveTargetSrcPath(importerSrcPath, specifier) {
  if (specifier === '@constants') return 'src/app/core/config/constants';
  if (specifier.startsWith('@core/')) return `${CORE_PREFIX}${specifier.slice('@core/'.length)}`;
  if (specifier.startsWith('@shared/')) {
    return `${SHARED_PREFIX}${specifier.slice('@shared/'.length)}`;
  }
  if (specifier.startsWith('@type/')) return `src/types/${specifier.slice('@type/'.length)}`;
  if (!specifier.startsWith('.')) return null;

  const importerDir = path.posix.dirname(importerSrcPath);
  const resolved = path.posix.normalize(path.posix.join(importerDir, specifier));
  return resolved.startsWith('src/') ? resolved : null;
}

/**
 * @param {string} srcPath
 * @returns {{ layer: 'core' | 'shared' | 'feature' | 'other', feature?: string }}
 */
function classifyLayer(srcPath) {
  if (srcPath.startsWith(CORE_PREFIX)) return { layer: 'core' };
  if (srcPath.startsWith(SHARED_PREFIX)) return { layer: 'shared' };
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
  if (!importerSrcPath.startsWith(APP_PREFIX) || !targetSrcPath.startsWith(APP_PREFIX)) {
    return null;
  }

  const isSpecFile = importerSrcPath.endsWith('.spec.ts');
  const source = classifyLayer(importerSrcPath);
  const target = classifyLayer(targetSrcPath);

  if (
    source.layer === 'feature' &&
    target.layer === 'feature' &&
    source.feature !== target.feature
  ) {
    return {
      messageId: 'crossFeatureImport',
      data: {
        sourceFeature: source.feature ?? '',
        targetFeature: target.feature ?? '',
      },
    };
  }

  if (source.layer === 'shared' && target.layer === 'feature') {
    return {
      messageId: 'sharedImportsFeature',
      data: {
        targetFeature: target.feature ?? '',
      },
    };
  }

  if (source.layer === 'core' && target.layer === 'feature') {
    return {
      messageId: 'coreImportsFeature',
      data: {
        targetFeature: target.feature ?? '',
      },
    };
  }

  if (source.layer === 'core' && target.layer === 'shared') {
    if (isSpecFile && targetSrcPath.startsWith(SHARED_MOCKS_PREFIX)) {
      return null;
    }
    return {
      messageId: 'coreImportsShared',
      data: {},
    };
  }

  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
const moduleBoundaries = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce architectural module boundaries between core/, shared/, and features/.',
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
    },
  },
  create(context) {
    const importerSrcPath = toRepoSrcPath(context.filename);
    if (!importerSrcPath) return {};

    /**
     * @param {any} node
     * @param {unknown} specifier
     */
    function verifySpecifier(node, specifier) {
      if (typeof specifier !== 'string') return;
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
        verifySpecifier(node.source, node.source?.value);
      },
      ExportNamedDeclaration(node) {
        if (node.source) verifySpecifier(node.source, node.source.value);
      },
      ExportAllDeclaration(node) {
        verifySpecifier(node.source, node.source?.value);
      },
      ImportExpression(node) {
        if (node.source?.type === 'Literal') {
          verifySpecifier(node.source, node.source.value);
        }
      },
    };
  },
};

export default moduleBoundaries;
