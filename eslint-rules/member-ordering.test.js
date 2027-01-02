// @ts-check
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './member-ordering.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

ruleTester.run('member-ordering', rule, {
  valid: [
    {
      filename: 'src/app/example.component.ts',
      code: `
        import {
          afterRenderEffect,
          Component,
          computed,
          contentChild,
          effect,
          inject,
          input,
          linkedSignal,
          model,
          output,
          signal,
          viewChild,
        } from '@angular/core';
        import { toObservable, toSignal } from '@angular/core/rxjs-interop';
        import { form } from '@angular/forms/signals';
        import { injectIsMutating, injectQuery } from '@tanstack/angular-query';
        import { createLocalStorageArraySignal } from '@core/config/local-storage-signal';

        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          static readonly TAG = 'example';
          private static instanceCount = 0;

          readonly id = input.required<string>();
          readonly value = model(0);
          readonly saved = output<string>();

          private readonly svc = inject(SomeService);
          readonly other = inject(OtherService);

          readonly header = viewChild<HTMLElement>('header');
          readonly slot = contentChild<HTMLElement>('slot');

          readonly dataQuery = injectQuery(() => this.svc.options(this.id()));
          private readonly pending = injectIsMutating(() => ({}));

          readonly count = signal(0);
          readonly persisted = createLocalStorageArraySignal<number>('key');
          readonly fromObs = toSignal(this.svc.stream$);
          readonly myForm = form(this.count);

          private readonly overview = computed(() => this.id());
          readonly isExpanded = linkedSignal({ source: this.overview, computation: () => false });
          readonly id$ = toObservable(this.id);

          readonly label = 'hi';
          protected readonly MAX = 10;
          private timer?: number;
          #secret = 1;

          private readonly syncEffect = effect(() => {});
          readonly renderFx = afterRenderEffect(() => {});

          constructor() {}

          ngOnInit(): void {}
          ngAfterViewInit(): void {}
          ngOnDestroy(): void {}

          get title(): string { return this.label; }
          set title(v: string) {}
          protected get internal(): number { return this.MAX; }
          private get secret(): number { return this.#secret; }

          static build(): void {}
          private static helper(): void {}

          open(): void {}
          protected onClick(): void {}
          private reset(): void {}
          #privateMethod(): void {}
        }
      `,
    },
    {
      filename: 'src/app/plain.ts',
      code: `
        export class Queue<T> {
          static readonly DEFAULT_LIMIT = 10;
          protected static shared = 0;
          private static count = 0;

          readonly id = 1;
          protected active = false;
          private items: T[] = [];
          #closed = false;

          constructor() {}

          get size(): number { return this.items.length; }
          private get closed(): boolean { return this.#closed; }

          static create<U>(): Queue<U> { return new Queue<U>(); }
          private static nextId(): number { return ++Queue.count; }

          push(item: T): void { this.items.push(item); }
          protected clear(): void { this.items = []; }
          private notify(): void {}
        }
      `,
    },
    {
      filename: 'src/app/aliased.component.ts',
      code: `
        import { Component as NgComponent, inject as ngInject, input as ngInput } from '@angular/core';

        @NgComponent({ selector: 't-alias', template: '' })
        export class AliasedComponent {
          readonly slug = ngInput<string>();
          private readonly svc = ngInject(SomeService);
        }
      `,
    },
    {
      filename: 'src/app/local-helper-not-angular.component.ts',
      code: `
        import { Component, inject } from '@angular/core';
        import { form } from './local-helper';

        @Component({ selector: 't-local', template: '' })
        export class LocalHelperComponent {
          private readonly svc = inject(SomeService);
          readonly data = form();
        }
      `,
    },
    {
      filename: 'src/app/example.component.spec.ts',
      code: `
        import { Component, inject, input } from '@angular/core';

        @Component({ selector: 't-host', template: '' })
        class TestHostComponent {
          private readonly svc = inject(SomeService);
          readonly slug = input<string>();
        }
      `,
    },
    {
      filename: 'src/global.d.ts',
      code: `
        declare class ExternalLib {
          private foo(): void;
          public bar: string;
        }
      `,
    },
    {
      filename: 'src/app/shared/helper/example.ts',
      code: `
        const DEFAULT_ID = 1;

        export interface PublicResult {
          value: InternalValue;
        }

        export function publicApi(): PublicResult {
          return { value: helper() };
        }

        interface InternalValue {
          id: number;
        }

        function helper(): InternalValue {
          return { id: DEFAULT_ID };
        }
      `,
    },
    {
      filename: 'src/types/schema.ts',
      code: `
        const baseSchema = { id: 1 };
        const nestedSchema = { base: baseSchema };

        export const publicSchema = { nested: nestedSchema };
      `,
    },
  ],
  invalid: [
    {
      filename: 'src/app/example.component.ts',
      code: `
        import { Component, inject, input, output } from '@angular/core';

        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          private readonly svc = inject(SomeService);
          readonly slug = input<string>();
          readonly closed = output<void>();
        }
      `,
      errors: [
        {
          messageId: 'wrongOrder',
          data: {
            name: 'slug',
            actual: 'input()',
            previousName: 'svc',
            previous: 'inject()',
          },
        },
        {
          messageId: 'wrongOrder',
          data: {
            name: 'closed',
            actual: 'output()',
            previousName: 'svc',
            previous: 'inject()',
          },
        },
      ],
    },
    {
      filename: 'src/app/example.component.ts',
      code: `
        import { Component, computed, effect, signal } from '@angular/core';

        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          readonly doubled = computed(() => this.count() * 2);
          readonly count = signal(0);
          readonly log = effect(() => {});
          readonly label = 'plain';
        }
      `,
      errors: [
        {
          messageId: 'wrongOrder',
          data: {
            name: 'count',
            actual: 'reactive state field',
            previousName: 'doubled',
            previous: 'derived signal field',
          },
        },
        {
          messageId: 'wrongOrder',
          data: {
            name: 'label',
            actual: 'public instance field',
            previousName: 'log',
            previous: 'effect()/afterRenderEffect()',
          },
        },
      ],
    },
    {
      filename: 'src/app/example.component.ts',
      code: `
        import { Component } from '@angular/core';

        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {
          private helper(): void {}
          open(): void {}
          ngOnDestroy(): void {}
          ngOnInit(): void {}
          constructor() {}
        }
      `,
      errors: [
        {
          messageId: 'wrongOrder',
          data: {
            name: 'open',
            actual: 'public method',
            previousName: 'helper',
            previous: 'private method',
          },
        },
        {
          messageId: 'wrongOrder',
          data: {
            name: 'ngOnDestroy',
            actual: 'lifecycle hook (ngOnDestroy)',
            previousName: 'helper',
            previous: 'private method',
          },
        },
        {
          messageId: 'wrongOrder',
          data: {
            name: 'ngOnInit',
            actual: 'lifecycle hook (ngOnInit)',
            previousName: 'helper',
            previous: 'private method',
          },
        },
        {
          messageId: 'wrongOrder',
          data: {
            name: 'constructor',
            actual: 'constructor',
            previousName: 'helper',
            previous: 'private method',
          },
        },
      ],
    },
    {
      filename: 'src/app/example.directive.ts',
      code: `
        import { Directive, OnDestroy, OnInit } from '@angular/core';

        @Directive({ selector: '[tExample]' })
        export class ExampleDirective implements OnInit, OnDestroy {
          ngOnDestroy(): void {}
          ngOnInit(): void {}
        }
      `,
      errors: [
        {
          messageId: 'wrongOrder',
          data: {
            name: 'ngOnInit',
            actual: 'lifecycle hook (ngOnInit)',
            previousName: 'ngOnDestroy',
            previous: 'lifecycle hook (ngOnDestroy)',
          },
        },
      ],
    },
    {
      filename: 'src/app/plain.ts',
      code: `
        export class Plain {
          private secret = 1;
          readonly visible = 2;

          run(): void {}

          constructor() {}
        }
      `,
      errors: [
        {
          messageId: 'wrongOrder',
          data: {
            name: 'visible',
            actual: 'public instance field',
            previousName: 'secret',
            previous: 'private instance field',
          },
        },
        {
          messageId: 'wrongOrder',
          data: {
            name: 'constructor',
            actual: 'constructor',
            previousName: 'run',
            previous: 'public method',
          },
        },
      ],
    },
    {
      filename: 'src/app/shared/helper/example.ts',
      code: `
        function helper(): number {
          return 1;
        }

        export function publicApi(): number {
          return helper();
        }
      `,
      errors: [
        {
          messageId: 'exportAfterPrivate',
          data: {
            name: 'publicApi',
            previousName: 'helper',
          },
        },
      ],
    },
    {
      filename: 'src/app/shared/helper/types.ts',
      code: `
        interface InternalType {
          id: number;
        }

        export class PublicService {
          getDefault(): InternalType {
            return { id: 1 };
          }
        }
      `,
      errors: [
        {
          messageId: 'exportAfterPrivate',
          data: {
            name: 'PublicService',
            previousName: 'InternalType',
          },
        },
      ],
    },
    {
      filename: 'src/app/shared/helper/constants-order.ts',
      code: `
        export function getTimeout(): number {
          return DEFAULT_TIMEOUT_MS;
        }

        const DEFAULT_TIMEOUT_MS = 5000;
      `,
      errors: [
        {
          messageId: 'constantNotAtTop',
          data: {
            name: 'DEFAULT_TIMEOUT_MS',
            previousName: 'getTimeout',
          },
        },
      ],
    },
  ],
});
