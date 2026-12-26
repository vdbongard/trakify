// @ts-check
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './property-modifiers.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

const INJECT_PRIVATE_READONLY = [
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
  },
];

ruleTester.run('property-modifiers', rule, {
  valid: [
    {
      name: 'allows private readonly on inject() from @angular/core',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { Component, inject } from '@angular/core';
        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          private readonly configService = inject(ConfigService);
          private readonly optionalService = inject(OptionalService, { optional: true });
          private readonly data = inject(MAT_DIALOG_DATA) as DialogData;
        }
      `,
    },
    {
      name: 'ignores inject() imported from another module when from is specified',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from './other-helper';
        export class Example {
          service = inject(SomeService);
        }
      `,
    },
    {
      name: 'ignores non-inject properties',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { Component, inject, signal } from '@angular/core';
        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          private readonly configService = inject(ConfigService);
          readonly count = signal(0);
          label = 'hello';
        }
      `,
    },
    {
      name: 'allows aliased inject import when private readonly is present',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject as ngInject } from '@angular/core';
        export class Example {
          private readonly configService = ngInject(ConfigService);
        }
      `,
    },
    {
      name: 'supports multiple rule specs and member calls (e.g. input.required)',
      options: [
        ...INJECT_PRIVATE_READONLY,
        {
          match: {
            initializerCall: {
              from: '@angular/core',
              name: ['input', 'output'],
              allowMemberCall: true,
            },
          },
          modifiers: {
            readonly: true,
          },
        },
      ],
      code: `
        import { inject, input, output } from '@angular/core';
        export class Example {
          readonly slug = input.required<string>();
          readonly saved = output<void>();
          private readonly configService = inject(ConfigService);
        }
      `,
    },
    {
      name: 'supports accessibility array, namePattern, decorators, and classDecorators',
      options: [
        {
          match: {
            namePattern: '^[A-Z][A-Z0-9_]*$',
            static: true,
          },
          modifiers: {
            readonly: true,
          },
        },
        {
          match: {
            classDecorators: ['Component'],
            decorators: ['HostBinding'],
          },
          modifiers: {
            accessibility: ['private', 'protected'],
          },
        },
      ],
      code: `
        @Component({ selector: 't-x', template: '' })
        export class Example {
          static readonly DEFAULT_LIMIT = 10;
          @HostBinding('class.active')
          protected isActive = true;
        }
      `,
    },
    {
      name: 'skips ambient declare class declarations',
      options: [
        {
          match: { namePattern: '^foo$' },
          modifiers: { readonly: true },
        },
      ],
      code: `
        declare class ExternalLib {
          foo: string;
        }
      `,
    },
    {
      name: 'allows private readonly on optional inject() with nullish fallback and namespace import',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import * as ng from '@angular/core';
        export class Example {
          private readonly persister = ng.inject(QUERY_PERSISTER, { optional: true }) ?? createFallback();
        }
      `,
    },
  ],
  invalid: [
    {
      name: 'flags missing private and readonly on inject()',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { Component, inject } from '@angular/core';
        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          configService = inject(ConfigService);
        }
      `,
      output: `
        import { Component, inject } from '@angular/core';
        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          private readonly configService = inject(ConfigService);
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'flags missing readonly when private is present',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          private configService = inject(ConfigService);
        }
      `,
      output: `
        import { inject } from '@angular/core';
        export class Example {
          private readonly configService = inject(ConfigService);
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'flags missing private when readonly is present',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          readonly configService = inject(ConfigService);
        }
      `,
      output: `
        import { inject } from '@angular/core';
        export class Example {
          private readonly configService = inject(ConfigService);
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'flags public or protected accessibility on inject()',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          public readonly a = inject(A);
          protected readonly b = inject(B);
        }
      `,
      output: `
        import { inject } from '@angular/core';
        export class Example {
          private readonly a = inject(A);
          private readonly b = inject(B);
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }, { messageId: 'invalidModifiers' }],
    },
    {
      name: 'flags inject() wrapped in TSAsExpression and aliased import',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject as ngInject } from '@angular/core';
        export class Example {
          data = ngInject(MAT_DIALOG_DATA) as DialogData;
        }
      `,
      output: `
        import { inject as ngInject } from '@angular/core';
        export class Example {
          private readonly data = ngInject(MAT_DIALOG_DATA) as DialogData;
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'preserves leading comments when autofixing',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          // Eagerly instantiate at startup.
          appStatus = inject(AppStatusService);
        }
      `,
      output: `
        import { inject } from '@angular/core';
        export class Example {
          // Eagerly instantiate at startup.
          private readonly appStatus = inject(AppStatusService);
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'reports without autofix when comments appear between modifiers and key',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          private /* keep */ appStatus = inject(AppStatusService);
        }
      `,
      output: null,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'reports without autofix on #private field when accessibility private is required',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          #configService = inject(ConfigService);
        }
      `,
      output: null,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'preserves decorators and other modifiers in canonical TypeScript order',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          @SomeDecorator()
          override service = inject(SomeService);
        }
      `,
      output: `
        import { inject } from '@angular/core';
        export class Example {
          @SomeDecorator()
          private override readonly service = inject(SomeService);
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'supports disallowing explicit public with accessibility: none and enforcing readonly: false',
      options: [
        {
          match: { namePattern: '^count$' },
          modifiers: { accessibility: 'none', readonly: false },
          description: 'Mutable counter',
        },
      ],
      code: `
        export class Counter {
          public readonly count = 0;
        }
      `,
      output: `
        export class Counter {
          count = 0;
        }
      `,
      errors: [
        {
          messageId: 'invalidModifiers',
          data: {
            subject: 'Mutable counter',
            name: 'count',
            requirement: 'not be declared with "public readonly"',
          },
        },
      ],
    },
    {
      name: 'supports allowMemberCall for input.required() and reports without autofix for array accessibility',
      options: [
        {
          match: {
            initializerCall: {
              from: '@angular/core',
              name: 'input',
              allowMemberCall: true,
            },
          },
          modifiers: {
            readonly: true,
          },
        },
        {
          match: {
            decorators: ['HostBinding'],
          },
          modifiers: {
            accessibility: ['private', 'protected'],
          },
        },
      ],
      code: `
        import { input } from '@angular/core';
        export class Example {
          slug = input.required<string>();
          @HostBinding('class.active')
          isActive = true;
        }
      `,
      output: `
        import { input } from '@angular/core';
        export class Example {
          readonly slug = input.required<string>();
          @HostBinding('class.active')
          isActive = true;
        }
      `,
      errors: [
        {
          messageId: 'invalidModifiers',
          data: {
            subject: 'Property',
            name: 'slug',
            requirement: 'be declared with "readonly"',
          },
        },
        {
          messageId: 'invalidModifiers',
          data: {
            subject: 'Property',
            name: 'isActive',
            requirement: 'use "private" or "protected"',
          },
        },
      ],
    },
    {
      name: 'supports computed property keys',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        const KEY = 'svc';
        export class Example {
          [KEY] = inject(SomeService);
        }
      `,
      output: `
        import { inject } from '@angular/core';
        const KEY = 'svc';
        export class Example {
          private readonly [KEY] = inject(SomeService);
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'flags optional inject() with nullish fallback and namespace import',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import * as ng from '@angular/core';
        export class Example {
          persister = ng.inject(QUERY_PERSISTER, { optional: true }) ?? createFallback();
        }
      `,
      output: `
        import * as ng from '@angular/core';
        export class Example {
          private readonly persister = ng.inject(QUERY_PERSISTER, { optional: true }) ?? createFallback();
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'skips autofix when a comment sits between two modifiers',
      options: INJECT_PRIVATE_READONLY,
      code: `
        import { inject } from '@angular/core';
        export class Example {
          public /* keep */ readonly configService = inject(ConfigService);
        }
      `,
      output: null,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'emits abstract before override in canonical TypeScript order',
      options: [
        {
          match: { namePattern: '^value$' },
          modifiers: { readonly: true },
        },
      ],
      code: `
        export abstract class Derived extends Base {
          abstract override value: number;
        }
      `,
      output: `
        export abstract class Derived extends Base {
          abstract override readonly value: number;
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'skips autofix when resulting modifier combination is invalid TypeScript',
      options: [
        {
          match: { namePattern: '^count$' },
          modifiers: { readonly: true },
        },
      ],
      code: `
        export class Example {
          accessor count = 0;
        }
      `,
      output: null,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'resolves aliased class decorators when matching classDecorators',
      options: [
        {
          match: {
            classDecorators: ['Component'],
            namePattern: '^title$',
          },
          modifiers: { readonly: true },
        },
      ],
      code: `
        import { Component as NgComponent } from '@angular/core';
        @NgComponent({ selector: 't-x', template: '' })
        export class Example {
          title = 'Hello';
        }
      `,
      output: `
        import { Component as NgComponent } from '@angular/core';
        @NgComponent({ selector: 't-x', template: '' })
        export class Example {
          readonly title = 'Hello';
        }
      `,
      errors: [{ messageId: 'invalidModifiers' }],
    },
    {
      name: 'enforces readonly without accessibility modifier on effect() and afterRenderEffect()',
      options: [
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
      code: `
        import { afterRenderEffect, effect } from '@angular/core';
        export class Example {
          private readonly syncTitle = effect(() => {});
          public readonly observeDom = afterRenderEffect(() => {});
          logState = effect(() => {});
          protected watchState = effect(() => {});
        }
      `,
      output: `
        import { afterRenderEffect, effect } from '@angular/core';
        export class Example {
          readonly syncTitle = effect(() => {});
          readonly observeDom = afterRenderEffect(() => {});
          readonly logState = effect(() => {});
          readonly watchState = effect(() => {});
        }
      `,
      errors: [
        {
          messageId: 'invalidModifiers',
          data: {
            subject: 'Effect property',
            name: 'syncTitle',
            requirement: 'not be declared with "private"',
          },
        },
        {
          messageId: 'invalidModifiers',
          data: {
            subject: 'Effect property',
            name: 'observeDom',
            requirement: 'not be declared with "public"',
          },
        },
        {
          messageId: 'invalidModifiers',
          data: {
            subject: 'Effect property',
            name: 'logState',
            requirement: 'be declared with "readonly"',
          },
        },
        {
          messageId: 'invalidModifiers',
          data: {
            subject: 'Effect property',
            name: 'watchState',
            requirement: 'be declared with "readonly" and not be declared with "protected"',
          },
        },
      ],
    },
  ],
});
