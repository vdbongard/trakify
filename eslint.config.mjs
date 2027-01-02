// @ts-check
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import angular from 'angular-eslint';
import singleAngularDeclaration from './eslint-rules/single-angular-declaration.js';
import memberOrdering from './eslint-rules/member-ordering.js';
import propertyModifiers from './eslint-rules/property-modifiers.js';
import maxInputs from './eslint-rules/max-inputs.js';
import moduleBoundaries from './eslint-rules/module-boundaries.js';

const trakifyPlugin = {
  rules: {
    'single-angular-declaration': singleAngularDeclaration,
    'member-ordering': memberOrdering,
    'property-modifiers': propertyModifiers,
    'max-inputs': maxInputs,
    'module-boundaries': moduleBoundaries,
  },
};

export default defineConfig([
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 't',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        [
          {
            type: 'element',
            prefix: 't',
            style: 'kebab-case',
          },
          {
            type: 'attribute',
            prefix: 't',
            style: 'camelCase',
          },
        ],
      ],
      '@typescript-eslint/explicit-function-return-type': 'error',
      '@typescript-eslint/no-useless-constructor': 'error',
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'default',
          format: ['camelCase'],
          filter: {
            regex:
              '^(watched_at|collected_at|rated_at|watchlisted_at|recommendations_at|commented_at|' +
              'paused_at|liked_at|blocked_at|settings_at|followed_at|following_at|pending_at|' +
              'requested_at|saved_filters|not_found|trakt-api-version|trakt-api-key|listed_at|' +
              'allow_comments|comment_count|created_at|display_numbers|item_count|sort_by|' +
              'sort_how|vip_ep|Authorization|last_episode|last_watched_at|last_updated_at|' +
              'start_at|updated_at|aggregate_credits|air_date|episode_count|episode_number|' +
              'first_aired|next_episode|poster_path|profile_path|reset_at|season_number|' +
              'still_path|credit_id|known_for_department|original_name|total_episode_count|' +
              'created_by|first_air_date|vote_count|vote_average|episode_run_time|' +
              'number_of_episodes|number_of_seasons|external_ids|twitter_id|instagram_id|' +
              'facebook_id|hidden_at|aired_episodes|available_translations|backdrop_path|' +
              'collected_count|collector_count|english_name|freebase_id|freebase_mid|' +
              'guest_stars|imdb_id|in_production|iso_3166_1|iso_639_1|last_air_date|' +
              'last_episode_to_air|list_count|logo_path|minutes_left|minutes_watched|next_episode_to_air|number_abs|' +
              'origin_country|original_language|original_title|play_count|production_code|' +
              'production_companies|production_countries|published_at|social_ids|spoken_languages|' +
              'tvdb_id|tvrage_id|user_count|watcher_count|access_token|access_token_stored_at|' +
              'series_regular|place_of_birth|' +
              'already_in_list|expires_at|first-list|id_token|keep-watching|refresh_token|' +
              'grant_type|client_id|redirect_uri|expires_in|error_description|Content-Type|Retry-After|' +
              'firebase_screen|firebase_screen_class|theme_color|background_color|' +
              'second-list|token_type|1|2|3|4|5|6|7|8|9|10|11|12|' +
              '\\[class\\.ticker\\]|\\[style\\.--animated-text-width\\]|\\(mouseenter\\)|' +
              '\\(mouseleave\\)|\\[class\\.ticker-active\\]|\\[class\\.ticker-shifted\\]|\\(pointerdown\\))$',
            match: false,
          },
          leadingUnderscore: 'allow',
        },
        {
          selector: 'variable',
          format: ['camelCase'],
        },
        {
          selector: 'classProperty',
          modifiers: ['protected', 'readonly'],
          format: ['PascalCase', 'UPPER_CASE'],
        },
        {
          selector: 'property',
          modifiers: ['static'],
          format: ['camelCase'],
        },
        {
          selector: 'property',
          modifiers: ['readonly'],
          format: ['camelCase', 'UPPER_CASE'],
        },
        {
          selector: 'typeLike',
          format: ['PascalCase'],
        },
        {
          selector: 'enumMember',
          format: ['UPPER_CASE'],
        },
        {
          selector: 'function',
          format: ['camelCase', 'PascalCase'],
        },
        {
          selector: 'variable',
          modifiers: ['const'],
          format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
        },
        {
          selector: 'import',
          format: ['camelCase', 'PascalCase'],
        },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.d.ts'],
    plugins: {
      trakify: trakifyPlugin,
    },
    rules: {
      'trakify/single-angular-declaration': 'error',
      'trakify/member-ordering': 'error',
      'trakify/max-inputs': ['error', { max: 8 }],
      'trakify/property-modifiers': [
        'error',
        {
          match: {
            initializerCall: {
              from: '@angular/core',
              name: 'inject',
            },
          },
          modifiers: {
            accessibility: 'private',
            readonly: true,
          },
          description: 'Injected property',
        },
        {
          match: {
            initializerCall: {
              from: '@angular/core',
              name: ['effect', 'afterRenderEffect'],
            },
          },
          modifiers: {
            accessibility: 'none',
            readonly: true,
          },
          description: 'Effect property',
        },
      ],
      '@angular-eslint/component-max-inline-declarations': ['error', { template: 0, styles: 0 }],
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 75, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 10],
      'max-depth': ['error', 3],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.d.ts'],
    plugins: {
      trakify: trakifyPlugin,
    },
    rules: {
      'trakify/module-boundaries': 'error',
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: [
      'src/app/core/http/zod.ts',
      'src/app/core/overlays/register-artwork-lightbox.ts',
      'src/app/core/overlays/artwork-lightbox.ts',
      'src/app/core/overlays/lazy-artwork-lightbox.ts',
      '**/*.spec.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'zod',
              message:
                "Import from '@core/http/zod' instead so Zod stays in jitless mode under strict CSP.",
            },
            {
              name: '@core/overlays/artwork-lightbox',
              message:
                "Use registerArtworkLightbox from '@core/overlays/register-artwork-lightbox' so lightbox opens wait for active view transitions and clean up automatically.",
            },
            {
              name: '@core/overlays/lazy-artwork-lightbox',
              message:
                "Use registerArtworkLightbox from '@core/overlays/register-artwork-lightbox' so lightbox opens wait for active view transitions and clean up automatically.",
            },
          ],
          patterns: [
            {
              group: [
                './artwork-lightbox',
                './lazy-artwork-lightbox',
                '**/artwork-lightbox',
                '**/lazy-artwork-lightbox',
              ],
              message:
                "Use registerArtworkLightbox from '@core/overlays/register-artwork-lightbox' so lightbox opens wait for active view transitions and clean up automatically.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'src/app/core/overlays/register-artwork-lightbox.ts',
      'src/app/core/overlays/artwork-lightbox.ts',
      'src/app/core/overlays/lazy-artwork-lightbox.ts',
      'src/**/*.spec.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'zod',
              message:
                "Import from '@core/http/zod' instead so Zod stays in jitless mode under strict CSP.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.spec.ts', 'src/app/shared/mocks/**/*.ts'],
    rules: {
      '@typescript-eslint/no-empty-function': 'off',
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      'max-lines': ['error', { max: 120, skipBlankLines: true, skipComments: true }],
      '@angular-eslint/template/conditional-complexity': ['error', { maxComplexity: 4 }],
      '@angular-eslint/template/cyclomatic-complexity': ['error', { maxComplexity: 10 }],
      '@angular-eslint/template/no-any': 'error',
      '@angular-eslint/template/no-duplicate-attributes': 'error',
      '@angular-eslint/template/no-empty-control-flow': 'error',
      '@angular-eslint/template/no-inline-styles': ['error', { allowBindToStyle: true }],
      '@angular-eslint/template/no-interpolation-in-attributes': 'error',
      '@angular-eslint/template/no-multi-token-class-key': 'error',
      '@angular-eslint/template/no-nested-tags': 'error',
      '@angular-eslint/template/no-non-null-assertion': 'error',
      '@angular-eslint/template/no-outerhtml': 'error',
      '@angular-eslint/template/no-positive-tabindex': 'error',
      '@angular-eslint/template/prefer-at-else': 'error',
      '@angular-eslint/template/prefer-at-empty': 'error',
      '@angular-eslint/template/prefer-built-in-pipes': 'error',
      '@angular-eslint/template/prefer-class-binding': 'error',
      '@angular-eslint/template/prefer-contextual-for-variables': 'error',
      '@angular-eslint/template/prefer-let-for-async-pipe': 'error',
      '@angular-eslint/template/prefer-self-closing-tags': 'error',
      '@angular-eslint/template/prefer-static-string-properties': 'error',
      '@angular-eslint/template/prefer-style-binding': 'error',
      '@angular-eslint/template/prefer-template-literal': 'error',
      '@angular-eslint/template/require-switch-default': 'error',
    },
  },
  {
    files: ['**/*.spec.ts/*.html'],
    rules: {
      'max-lines': 'off',
      '@angular-eslint/template/no-inline-styles': 'off',
    },
  },
  {
    ignores: ['dist/', '.angular/', '.vscode/', '.github/'],
  },
]);
