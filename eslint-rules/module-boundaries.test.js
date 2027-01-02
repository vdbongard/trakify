// @ts-check
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './module-boundaries.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

ruleTester.run('module-boundaries', rule, {
  valid: [
    {
      filename: '/repo/src/app/features/shows/pages/show/show.component.ts',
      code: `
        import { ShowService } from '@core/data/shows/show.service';
        import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
        import { clamp } from '../../helpers/clamp';
      `,
    },
    {
      filename: '/repo/src/app/shared/ui/shows/shows.component.ts',
      code: `
        import { ViewTransitionService } from '@core/transitions/view-transition.service';
        import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
      `,
    },
    {
      filename: '/repo/src/app/core/sync/sync.service.ts',
      code: `
        import { AuthService } from '@core/auth/auth.service';
        import { ShowService } from '@core/data/shows/show.service';
      `,
    },
    {
      filename: '/repo/src/app/core/sync/sync.service.spec.ts',
      code: `
        import { mockShow } from '@shared/mocks/mockShow';
      `,
    },
    {
      filename: '/repo/src/app/app.routes.ts',
      code: `
        import showRoutes from './features/shows/routes';
        export const loadLists = () => import('./features/lists/lists.component');
      `,
    },
  ],
  invalid: [
    {
      filename: '/repo/src/app/features/people/person-state.service.ts',
      code: `import { ShowComponent } from '../shows/pages/show/show.component';`,
      errors: [{ messageId: 'crossFeatureImport' }],
    },
    {
      filename: '/repo/src/app/features/shows/pages/show/show.component.ts',
      code: `export const load = () => import('../../../lists/lists.component');`,
      errors: [{ messageId: 'crossFeatureImport' }],
    },
    {
      filename: '/repo/src/app/shared/dialogs/dialog.service.ts',
      code: `import { ListsComponent } from '../../features/lists/lists.component';`,
      errors: [{ messageId: 'sharedImportsFeature' }],
    },
    {
      filename: '/repo/src/app/core/data/episodes/episode.api.service.ts',
      code: `import { formatForTraktApi } from '../../../features/shows/pages/upcoming/upcoming.helpers';`,
      errors: [{ messageId: 'coreImportsFeature' }],
    },
    {
      filename: '/repo/src/app/core/sync/sync.service.ts',
      code: `import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';`,
      errors: [{ messageId: 'coreImportsShared' }],
    },
    {
      filename: '/repo/src/app/core/sync/sync.service.ts',
      code: `import { mockShow } from '@shared/mocks/mockShow';`,
      errors: [{ messageId: 'coreImportsShared' }],
    },
  ],
});
