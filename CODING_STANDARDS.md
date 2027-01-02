# CODING_STANDARDS.md

> Source of truth for volatile Angular guidance is the `@angular-developer` skill. Load it before writing code. This file only locks repo-specific choices enforceable by config or review.

## 1. Toolchain

- Package manager: `pnpm` (`pnpm ci` for clean install).
- Format: `oxfmt` (printWidth 100, singleQuote, see `.oxfmtrc.json`).
- Lint: `angular-eslint`, `pnpm lint:check` (no fix) / `pnpm lint` (fix).
- CI order: `format:check`, `lint:check`, `test:coverage`, `e2e`.
- Fix-all: `pnpm fix` (format + lint).

## 2. TypeScript

- Strict mode on (`strict`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `strictTemplates`, `strictInjectionParameters`), see `tsconfig.json`.
- Target `ES2022`, module `preserve`.
- Explicit function return types required (`@typescript-eslint/explicit-function-return-type` in `eslint.config.mjs`).
- Place pure, framework-agnostic utilities in `src/app/core/utils/` (when needed by `core/`) or `src/app/shared/utils/` (when shared across features), or colocate them right beside their sole caller. Place core Angular DI/lifecycle helpers that call `inject()` (such as `track-view-transitions.ts` or `register-artwork-lightbox.ts`) in the matching `src/app/core/<capability>/` folder.
- Validate external API responses with Zod via `parseResponse` operator (`@core/http/parse-response`).
- Use path aliases for cross-layer and cross-subfolder imports (`@constants`, `@core/*`, `@shared/*`, `@type/*`), and relative imports for sibling modules or intra-feature imports inside `src/app/features/<feature>/` (features intentionally have no path alias).

## 3. Angular core

- Angular 22, standalone-only. Do NOT set `standalone: true` in decorators.
- Application builder `@angular/build:application`.
- Reactivity: signals + `computed`, `linkedSignal` for linked state, `effect` only for logging / third-party DOM (`afterRenderEffect`).
- `effect` / `afterRenderEffect` only as a class property named `readonly <description>` (e.g. `readonly setTitle = effect(...)`), never `private readonly` (enforced by `trakify/property-modifiers` in `eslint.config.mjs`) and never an anonymous `effect()` call inside a constructor or method.
- Never use the `ngOnChanges` lifecycle hook. Derive state from inputs with signal APIs: `computed` for pure derivations, `linkedSignal` for state that must reset (or freeze) when an input changes.
- Templates: native control flow `@if` / `@for` / `@switch`, never `*ngIf` / `*ngFor` / `*ngSwitch`.
- Components: `input()` / `output()` functions, not decorators. Always use external `templateUrl` and `styleUrl` files — never inline `template` or `styles` in production components (enforced by `@angular-eslint/component-max-inline-declarations` and `angular.json` component schematics).
- **Component & directive input limit and composition**:
  - Max **8** inputs (`input()`, `input.required()`, `model()`, `model.required()`, `@Input()`, or metadata `inputs`) per `@Component` or `@Directive` (enforced by `trakify/max-inputs` in `eslint.config.mjs`).
  - Treat the limit as a composition guardrail, **not** an invitation to stuff unrelated fields into a single "junk drawer" `config` input object. Grouping fields into an object is only appropriate when they represent a cohesive domain or value concept whose fields change together (e.g. `ShowInfo`, `ArtworkFallbackOptions`).
  - Prefer **content projection** (`<ng-content>` with named slots and fallback content, or `<ng-template>` + `NgTemplateOutlet` for conditional/repeated slots) over boolean mode flags (`with*`, `show*`, `without*`).
  - Prefer **compound components + hierarchical DI** (`providers` / `viewProviders` with an `InjectionToken`) over prop-drilling the same inputs and outputs through multiple nested wrapper/item layers.
  - Prefer **component-scoped feature state services** (`providers: [FeatureStateService]`, e.g. `PersonStateService`) for page-private `ui/` sections that are never reused across features, keeping `@shared/ui/` primitives pure and stateless.
  - Prefer **directives** (`hostDirectives` or attribute directives) for orthogonal cross-cutting behavior (view transitions, gestures, scroll/ripple behavior) rather than repeating inputs on every component.
  - Prefer **host styling and CSS custom properties** over `*Class` string inputs (`imageClass`, `placeholderClass`).
  - Prefer **focused variant components** over a single mega-configurable component controlled by combinatorial boolean flags.
- DI: `inject()` function, not constructor injection. Always declare `inject()` class properties as `private readonly` (enforced by `trakify/property-modifiers` in `eslint.config.mjs`). Respect hierarchical injectors (`providers` vs `viewProviders`).
- Class & module member ordering (enforced by `trakify/member-ordering` in `eslint.config.mjs`):
  - Module top-level: `UPPER_CASE` `const` constants at the top, followed by `export` declarations (`export function`, `export class`, `export const`, `export type`/`interface`, etc.), followed by non-exported declarations (except when a non-exported `const`/`let`/`class`/`enum` is eagerly referenced at module initialization time by an exported declaration).
  - Angular classes (`@Component`, `@Directive`, `@Injectable`, `@Pipe`): static fields → `input()` → `model()` → `output()` → `inject()` → `viewChild`/`viewChildren` → `contentChild`/`contentChildren` → TanStack Query (`injectQuery`/`injectQueries`/`injectInfiniteQuery`/`injectMutation`/`injectIsMutating`/`injectIsRestoring`) → reactive state (`signal`/`createLocalStorage*Signal`/`toSignal`/`form`) → derived signals (`computed`/`linkedSignal`/`toObservable`) → plain instance fields → `effect`/`afterRenderEffect` → `constructor` → lifecycle hooks (`ngOnInit` → … → `ngAfterViewInit` → `ngOnDestroy`) → getters/setters → static methods → instance methods.
  - Plain classes: static fields → instance fields → `constructor` → getters/setters → static methods → instance methods.
  - Visibility (`public` → `protected` → `private`/`#private`) applies within static/plain fields, accessors, and methods; Angular semantic tiers preserve declaration order to respect ES2022 initializer dependencies.
- Subscriptions: `takeUntilDestroyed()` from `@angular/core/rxjs-interop`.
- Pipes: prefer pipes in templates; outside templates reuse plain formatting functions, do not inject pipes to call `transform()`.

## 4. Naming, selectors, files

- Selector prefix `t`: components `t-*` kebab-case, directives `t*` camelCase (enforced in `eslint.config.mjs`).
- **No abbreviations in names**: Use full words for variables, parameters, properties, functions, methods, classes, and types (e.g. `queryOptions` instead of `queryOpts`, `request` instead of `req`, `response` instead of `res`, `error` instead of `err`, `element` instead of `el`, `index` instead of `i`). Only inside small inline arrow functions (e.g. `array.map(...)`, `filter(...)`, `find(...)`) is it fine to shorten longer variable names. Standard acronyms, units, domain terms, and established web/programming/framework conventions (`id`, `url`, `http`, `api`, `ui`, `dom`, `css`, `html`, `tmdb`, `db`, `src`, `init`, `tmp`, `ms`, `px`, `min`, `max`, `config`, `auth`, `sync`, `stats`, `info`, `meta`, `queryFn`, `pageParam`, `queryParams`, `destroyRef`, `dialogRef`, `snackBarRef`, and comparator/loop variables like `a`/`b` or `for (let i = 0; ...)`) remain allowed.
- Follow `angular-developer` naming conventions reference (intent over role) for files, components, services, directives, pipes.
- Single quotes, 2-space indent.
- **Project structure & module boundaries** (enforced by `trakify/module-boundaries` in `eslint.config.mjs`):
  - **Core** (`src/app/core/`): Component-free application infrastructure and cross-feature domain data — `auth/`, `config/`, `http/`, `query/`, `data/` (`shows/`, `show-progress/`, `episodes/`, `lists/`, `tmdb/`, `translations/`), `sync/`, `transitions/`, `overlays/`, `media/`, `routing/`, `utils/`. May only import from `core/` and `@type/*` (plus `@shared/mocks/*` in `*.spec.ts`).
  - **Shared** (`src/app/shared/`): Cross-feature reusable building blocks — `ui/`, `layout/`, `dialogs/`, `mutations/`, `directives/`, `paging/`, `utils/`, `styles/`, `mocks/`. May import from `core/`, `shared/`, and `@type/*`, never from `features/`.
  - **Features** (`src/app/features/<feature>/`): Vertical domain slices (`routes.ts`, optional `data/`, `pages/`, `ui/`, `helpers/`). May import from `core/`, `shared/`, `@type/*`, and themselves — **never from another feature**.
  - **Types** (`src/types/`): Shared type & schema definitions (e.g. `Show`, `Episode`, `Stats`, plus domain folders `src/types/trakt/` and `src/types/tmdb/`). May only import from `src/types/` and `core/`.
- **File size, complexity, and split-before-growing**:
  - Enforced by `eslint.config.mjs` on non-spec `src/**/*.ts` files: max **250** code lines per TypeScript file (`max-lines`, excluding blank lines and comments), max **75** code lines per function/method (`max-lines-per-function`), max **10** cyclomatic complexity (`complexity`), and max **3** block nesting depth (`max-depth`).
  - Enforced on `**/*.html` templates: max **120** code lines per template (`max-lines`, excluding blank lines and comments), max **10** template cyclomatic complexity (`@angular-eslint/template/cyclomatic-complexity`), max **4** conditional complexity (`@angular-eslint/template/conditional-complexity`), no non-null assertions (`!`) or static inline `style`, and modern Angular template conventions (self-closing tags, template literals, contextual `@for` variables, `@else`/`@empty`, class/style bindings).
  - **Split before growing**: Before adding new responsibilities or >40 lines to a file near its limit, extract a cohesive child `ui/` or `@shared/ui/` component, a specialized domain/state service, or a pure sibling `*.helpers.ts` / `@core/utils/*` module instead of growing an existing file.
  - **No re-export barrel files**: When splitting a file into smaller modules, update caller imports directly rather than introducing `index.ts` or re-export barrel files.

## 5. State and data

- Server state & persistence: always TanStack Angular Query (`provideTanStackQuery` in `app.config.ts`) with native IndexedDB persistence (`QueryPersistenceService`, `src/app/core/query/query-persistence.ts`, 3-tier policy in ADR 0015). Do not use `resource` / `httpResource`.
- Sync: `SyncService` orchestrates Trakt `lastActivity`-driven incremental Sync over `QueryClient`.
- Mutations: TanStack Query `injectMutation` across `ExecuteService` and `DialogService` with `mutationKeys`, cache-based optimistic updates (`onMutate`/`onError`/`onSettled`), `context.client.isMutating(...) === 1` concurrency gating, and `injectIsMutating` for pending UI states (ADR 0011).
- Client-only preferences: lightweight `localStorage` signals (`src/app/core/config/local-storage-signal.ts`) for `ConfigService` (`config`) and `ShowService.favorites` (`favorites`).
- Sync flow details (hydration wait, gate, bookkeeping, cache buster, traps): `docs/agents/sync-flow.md`.
- Domain terms: see `GLOSSARY.md` (Show, Season, Episode, Watchlist, History, Favorite, Trakt, TMDB).

## 6. HTTP, routing, forms

- HTTP: `provideHttpClient` + TanStack Angular Query, `api-auth` interceptor adds Trakt OAuth header.
- API endpoints: `src/app/core/http/api.ts`. OAuth via `angular-oauth2-oidc`, see `docs/agents/trakt-oauth.md`.
- Routing: lazy `loadComponent` (except the landing discovery route when eager loading avoids an LCP chunk waterfall), `defineRoutes` with static/dynamic segments, guards `loggedIn` / `loggedOut`, resolvers via `ResolveFn`, `<router-outlet>` nesting as needed.
- Forms: always Signal Forms.

## 7. Styling and a11y

- Material 3 theme in `src/theme/`, variables/mixins in `src/app/shared/styles/`.
- Component-scoped styles.
- **Layout spacing**: Always use `display: flex` or `display: grid` with `gap` on the parent container for spacing between sibling elements instead of `margin` on child elements. Typography spacing via the design system is allowed but without introducing additional margins. Reserve `margin` only for non-sibling concerns: `margin: 0` resets, `margin: 0 auto` / `margin-inline: auto` centering, negative full-bleed offsets, clearing fixed elements, or third-party/Material internal overrides where the parent container is not controlled.
- Accessibility lint (`templateAccessibility`) must pass. Use Angular Aria patterns for Accordion, Listbox, Combobox, Menu, Tabs, Toolbar, Tree, Grid.

## 8. Testing

- Unit: Vitest via `@angular/build:unit-test`, `*.spec.ts` alongside source, globals enabled.
- Mocks in `src/app/shared/mocks/`.
- Prefer single-file runs: `pnpm test --include='src/path/to.spec.ts'`.
- Full `pnpm test` / `pnpm e2e` only pre-commit or on explicit request.
- E2E: Playwright, helpers in `e2e/` (`seed.ts`, `fixtures.ts`, `api.ts`, call `blockExternalTraffic` first).
