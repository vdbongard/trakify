# Lint and formatting policy

The ESLint configuration encodes a few choices that are not obvious from the rule names alone.

## TypeScript rules

- `@typescript-eslint/explicit-function-return-type` is an error. Explicit return types keep the
  public surface readable and stop inference from leaking implementation types.
- `@typescript-eslint/ban-ts-comment` is an error (via `tseslint.configs.recommended`). Type
  suppressions are disallowed; narrow or fix types instead.
- `@typescript-eslint/no-empty-function` is enforced on production code (via
  `tseslint.configs.stylistic`) and disabled only on `**/*.spec.ts` and
  `src/app/shared/mocks/**/*.ts`, where tests and mocks override callbacks with noop stubs.
- `@typescript-eslint/no-useless-constructor` is an error. A useless constructor can be removed
  without changing behaviour.
- `@angular-eslint/component-max-inline-declarations` is an error with `{ template: 0, styles: 0 }`
  on non-spec `src/**/*.ts` files. Production components must use external `templateUrl` and
  `styleUrl` files (aligned with `angular.json` `@schematics/angular:component` defaults) instead
  of inline `template` or `styles` declarations; test stubs in `*.spec.ts` may still use inline
  templates.
- `trakify/single-angular-declaration` (`eslint-rules/single-angular-declaration.js`) is an error
  on non-spec `src/**/*.ts` files. Angular artifact files (`.component.ts`, `.service.ts`,
  `.directive.ts`, `.pipe.ts`, `.guard.ts`, `.interceptor.ts`, `.resolver.ts`, `.module.ts`, or
  any file with `@Component`, `@Injectable`, `@Directive`, `@Pipe`, `@NgModule`, or functional
  guard/interceptor/resolver types) may only contain a single top-level class or function
  declaration. Move closely related helpers, constants, or types into a sibling file, or general
  reusable ones into `@core/*`, `@constants`, `@type/*`, or `@shared/*`.
- `trakify/member-ordering` (`eslint-rules/member-ordering.js`) is an error on non-spec, non-`.d.ts`
  `src/**/*.ts` files. It enforces Angular-semantic member ordering on decorated Angular classes
  (`@Component`, `@Directive`, `@Injectable`, `@Pipe`, `@NgModule`) and standard visibility/kind
  ordering on plain classes in one rule — avoiding conflicts with `@typescript-eslint/member-ordering`
  (which cannot distinguish signal/DI fields from plain fields) and without external plugin
  dependencies. Plain instance fields intentionally sit after derived signals (`computed`,
  `linkedSignal`, `toObservable`) and Angular semantic tiers preserve declaration order (no
  visibility sub-sorting inside them) so synchronous ES2022 class-field initializers such as
  `linkedSignal({ source: this.someComputed })`, `createPagedSlice(this.showsInfos)`, and
  `this.signal.asReadonly()` remain runtime-safe. The rule is diagnostic-only (no `--fix`) for the
  same ES2022 initializer-safety reason as `@typescript-eslint/member-ordering`.
- `trakify/property-modifiers` (`eslint-rules/property-modifiers.js`) is an error on non-spec,
  non-`.d.ts` `src/**/*.ts` files. Neither `typescript-eslint` nor `angular-eslint` ships a rule
  that enforces arbitrary TypeScript modifier keywords (such as `private readonly`) on properties
  matched by their initializer call without type-aware linting. `trakify/property-modifiers` is
  configured with declarative `{ match, modifiers }` specs (supporting `initializerCall` with module
  source resolution, `namePattern`, `static`, `decorators`, `classDecorators`, and TypeScript
  keywords `accessibility`, `readonly`, `static`, `override`, `declare`) so future property-keyword
  conventions can be added via `eslint.config.mjs` without new rule files. It currently enforces
  `private readonly` on `@angular/core` `inject()` properties and `readonly` (without an
  accessibility modifier) on `@angular/core` `effect()` and `afterRenderEffect()` properties, and
  supports `--fix`.
- `trakify/max-inputs` (`eslint-rules/max-inputs.js`) is an error with `{ max: 8 }` on non-spec,
  non-`.d.ts` `src/**/*.ts` files. It caps the total number of inputs (`input()`, `input.required()`,
  `model()`, `model.required()`, `@Input()`, and metadata `inputs`) on `@Component` and `@Directive`
  classes. Components exceeding 8 inputs almost always signal prop drilling, boolean-flag explosion,
  or mixed responsibilities; resolve violations with content projection, hierarchical DI,
  directives, or cohesive domain models rather than uncohesive "junk drawer" config objects.
- `trakify/module-boundaries` (`eslint-rules/module-boundaries.js`) is an error on all non-`.d.ts`
  `src/**/*.ts` files (including `*.spec.ts`). It enforces unidirectional architectural layers
  across `core/`, `shared/`, `features/`, and `src/types/`: `features/<name>/` may import from
  `core/`, `shared/`, `@type/*`, and itself, never from another feature or app-root/dev; `shared/`
  may import from `core/`, `shared/`, and `@type/*`, never from `features/` or app-root/dev;
  `core/` may only import from `core/` and `@type/*` (with `@shared/mocks/*` permitted in
  `*.spec.ts`); and `src/types/` may only import from `src/types/` and `core/`.
- `max-lines` (`{ max: 250, skipBlankLines: true, skipComments: true }`),
  `max-lines-per-function` (`{ max: 75, skipBlankLines: true, skipComments: true }`), `complexity`
  (`10`), and `max-depth` (`3`) are errors on non-spec, non-`.d.ts` `src/**/*.ts` files. They
  enforce hard ceilings against monolithic services, components, and tangled branching while
  leaving room for cohesive domain modules. When a file or function approaches a ceiling, split
  along real domain or UI seams (child components, specialized services, guard clauses, or pure
  sibling helpers) and update imports directly without re-export barrel files.

## Template rules

- `max-lines` (`{ max: 120, skipBlankLines: true, skipComments: true }`),
  `@angular-eslint/template/cyclomatic-complexity` (`{ maxComplexity: 10 }`), and
  `@angular-eslint/template/conditional-complexity` (`{ maxComplexity: 4 }`) are errors on
  `**/*.html` templates (with `max-lines` and `no-inline-styles` relaxed for inline test templates
  in `**/*.spec.ts/*.html`). They keep templates concise and push complex branching into focused
  presentational `ui/` components or `computed()` signals.
- Modern Angular HTML best-practice rules are also errors on `**/*.html`: `no-any`,
  `no-duplicate-attributes`, `no-empty-control-flow`, `no-inline-styles` (`{ allowBindToStyle: true }`, banning static `style="..."` while allowing
  dynamic `[style.*]` bindings), `no-interpolation-in-attributes`, `no-multi-token-class-key`,
  `no-nested-tags`, `no-non-null-assertion`, `no-outerhtml`, `no-positive-tabindex`,
  `prefer-at-else`, `prefer-at-empty`, `prefer-built-in-pipes`, `prefer-class-binding`,
  `prefer-contextual-for-variables`, `prefer-let-for-async-pipe`, `prefer-self-closing-tags`,
  `prefer-static-string-properties`, `prefer-style-binding`, `prefer-template-literal`, and
  `require-switch-default`.

## Naming

- Selectors use the `t` prefix: `t-*` (kebab-case) for element components, and `t*` (camelCase)
  for directives and attribute-selector components (such as `[tTicker]` on native semantic host
  elements).
- `naming-convention` allows `PascalCase` for custom objects and `UPPER_CASE` for constants;
  `camelCase` is the default for variables.
- The long allowlist of snake_case names exists because Trakt and TMDB payload fields keep their API
  spelling. Adding a new API field means adding it to that list, not renaming the field.

## Comments

Comments are allowed. Short, concise comments are fine to explain non-obvious behavior for specific
lines. Broader architectural decisions and cross-cutting rationale belong in `docs/adr/`. Vendored
CSS under `src/app/shared/styles/manual/` keeps its upstream `@docs` metadata and is not linted.
