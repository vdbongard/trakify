// @ts-check
'use strict';

const { describe, it } = require('node:test');
const { RuleTester } = require('eslint');
const tseslint = require('typescript-eslint');
const rule = require('./single-angular-declaration');

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

ruleTester.run('single-angular-declaration', rule, {
  valid: [
    {
      filename: 'src/app/example.component.ts',
      code: `
        import { Component } from '@angular/core';
        @Component({ selector: 't-example', template: '' })
        export class ExampleComponent {}
      `,
    },
    {
      filename: 'src/app/app.ts',
      code: `
        import { Component } from '@angular/core';
        @Component({ selector: 't-root', template: '' })
        export default class App {}
      `,
    },
    {
      filename: 'src/app/shared/interceptors/api-auth.interceptor.ts',
      code: `
        import type { HttpInterceptorFn } from '@angular/common/http';
        export const apiAuthInterceptor: HttpInterceptorFn = (req, next) => next(req);
      `,
    },
    {
      filename: 'src/app/shared/guards/logged-in.guard.ts',
      code: `
        export function loggedIn(): boolean {
          return true;
        }
      `,
    },
    {
      filename: 'src/app/shared/helper/example.helpers.ts',
      code: `
        export const FOO = 1;
        export interface Bar { a: number }
        export function baz(): number { return FOO; }
      `,
    },
    {
      filename: 'src/app/example.component.spec.ts',
      code: `
        import { Component } from '@angular/core';
        const FIXTURE = 1;
        @Component({ selector: 't-host', template: '' })
        class TestHostComponent {}
      `,
    },
  ],
  invalid: [
    {
      filename: 'src/app/example.service.ts',
      code: `
        import { Injectable } from '@angular/core';
        const TIMEOUT = 1000;
        export interface ExampleOptions { id: number; }
        function helper(): number { return TIMEOUT; }
        @Injectable({ providedIn: 'root' })
        export class ExampleService {}
      `,
      errors: [
        { messageId: 'extraDeclaration', data: { kind: 'const' } },
        { messageId: 'extraDeclaration', data: { kind: 'interface' } },
        { messageId: 'extraDeclaration', data: { kind: 'function' } },
      ],
    },
    {
      filename: 'src/app/example.component.ts',
      code: `
        import { Component, Injectable } from '@angular/core';
        @Injectable()
        class LocalHelperService {}
        @Component({ selector: 't-example', template: '' })
        export default class ExampleComponent {}
      `,
      errors: [{ messageId: 'extraDeclaration', data: { kind: 'class' } }],
    },
    {
      filename: 'src/app/app.ts',
      code: `
        import { Component } from '@angular/core';
        type Mode = 'a' | 'b';
        @Component({ selector: 't-root', template: '' })
        export class App {}
      `,
      errors: [{ messageId: 'extraDeclaration', data: { kind: 'type' } }],
    },
    {
      filename: 'src/app/shared/interceptors/auth.ts',
      code: `
        import type { HttpInterceptorFn } from '@angular/common/http';
        const HEADER = 'X-Test';
        export const authInterceptor: HttpInterceptorFn = (req, next) => next(req);
      `,
      errors: [{ messageId: 'extraDeclaration', data: { kind: 'const' } }],
    },
    {
      filename: 'src/app/example.service.ts',
      code: `
        import { Injectable } from '@angular/core';
        export { foo } from './example.helpers';
        @Injectable({ providedIn: 'root' })
        export class ExampleService {}
      `,
      errors: [{ messageId: 'extraDeclaration', data: { kind: 're-export' } }],
    },
    {
      filename: 'src/app/example.directive.ts',
      code: `
        export const NOT_A_DIRECTIVE = 42;
      `,
      errors: [{ messageId: 'extraDeclaration', data: { kind: 'const' } }],
    },
  ],
});
