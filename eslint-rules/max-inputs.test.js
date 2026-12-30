// @ts-check
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './max-inputs.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

ruleTester.run('max-inputs', rule, {
  valid: [
    {
      options: [{ max: 2 }],
      code: `
        import { Component, input, model } from '@angular/core';
        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          readonly first = input<string>();
          readonly second = model(false);
        }
      `,
    },
    {
      options: [{ max: 2 }],
      code: `
        import { Directive, input, output } from '@angular/core';
        @Directive({ selector: '[tExample]' })
        export class ExampleDirective {
          readonly first = input.required<string>();
          readonly second = input(0);
          readonly changed = output<void>();
        }
      `,
    },
    {
      options: [{ max: 1 }],
      code: `
        import { Injectable } from '@angular/core';
        import { input } from './custom-input';
        @Injectable({ providedIn: 'root' })
        export class NotAComponent {
          a = input();
          b = input();
        }
      `,
    },
  ],
  invalid: [
    {
      options: [{ max: 2 }],
      code: `
        import { Component, input, model } from '@angular/core';
        @Component({ selector: 't-heavy', template: '' })
        export class HeavyComponent {
          readonly a = input<string>();
          readonly b = input.required<number>();
          readonly c = model.required<boolean>();
        }
      `,
      errors: [
        {
          messageId: 'tooManyInputs',
          data: { kind: 'Component', name: 'HeavyComponent', count: '3', max: '2' },
        },
      ],
    },
    {
      options: [{ max: 2 }],
      code: `
        import { Directive, input, Input } from '@angular/core';
        @Directive({ selector: '[tHeavy]' })
        export class HeavyDirective {
          readonly a = input<string>();
          @Input() b = '';
          @Input() set c(_value: string) {}
        }
      `,
      errors: [
        {
          messageId: 'tooManyInputs',
          data: { kind: 'Directive', name: 'HeavyDirective', count: '3', max: '2' },
        },
      ],
    },
    {
      options: [{ max: 2 }],
      code: `
        import * as ng from '@angular/core';
        @ng.Component({ selector: 't-ns', template: '', inputs: ['metaInput'] })
        export class NamespaceComponent {
          readonly a = ng.input<string>();
          readonly b = ng.input.required<number>();
        }
      `,
      errors: [
        {
          messageId: 'tooManyInputs',
          data: { kind: 'Component', name: 'NamespaceComponent', count: '3', max: '2' },
        },
      ],
    },
  ],
});
