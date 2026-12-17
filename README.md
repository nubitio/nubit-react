# Nubit React

Opinionated React admin stack for API Platform / Hydra backends — and any REST API.

Nine packages, published lockstep under the `@nubitio` npm scope:

| Package                                        | Description                                                          |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| [`@nubitio/core`](packages/core)               | Runtime foundation: HTTP client, event bus, i18n, Mercure SSE        |
| [`@nubitio/ui`](packages/ui)                   | Visual primitives and theme system (light/dark, density, accent)     |
| [`@nubitio/admin`](packages/admin)             | Responsive admin shell: sidebar, header, screen-size utilities       |
| [`@nubitio/crud`](packages/crud)               | Declarative CRUD engine: field DSL, forms, datagrids, RBAC           |
| [`@nubitio/hydra`](packages/hydra)             | Schema discovery and data sources from Hydra/OpenAPI docs            |
| [`@nubitio/dashboard`](packages/dashboard)     | Declarative dashboards (stat cards, charts, tables) and a pivot grid |
| [`@nubitio/devextreme`](packages/devextreme)   | Optional DevExtreme grid and form adapters                           |
| [`@nubitio/react-admin`](packages/react-admin) | Batteries-included umbrella — install this one                       |
| [`@nubitio/eject`](packages/eject)             | CLI for generating explicit fields and pages from discovered schemas |

## Architecture

See [`docs/architecture/`](docs/architecture/README.md) for the full pipeline, field-resolution rules, complexity tiers, and debug breakpoints.

In development, `createNubitApp({ devTools: true })` shows a **Nubit DevTools** panel with per-field mapping reasons. The browser console prints `[SmartCRUD]` hints when fields are auto-inferred.

### Eject explicit definitions

```bash
pnpm eject eject fields /api/products --docs http://localhost:8000/api/docs.jsonld --out src/products.fields.ts
pnpm eject eject page ProductsPage /api/products --out src/pages/ProductsPage.tsx
```

## Quick start

```bash
npm install @nubitio/react-admin
```

See [`examples/admin-demo`](examples/admin-demo) for a complete app: admin shell, UI showcase, and a CRUD page running against a public REST API.

English strings by default; Spanish ships built-in (`ES_UI_STRINGS` + i18next bundles). See each package README for details.

## Overriding styles

Every package's stylesheet is in the `nubit` [cascade layer](https://developer.mozilla.org/docs/Web/CSS/@layer).
A rule an application writes outside a layer wins over the library's, whatever its specificity and whichever
stylesheet the bundler loads last: override with a plain class, never with `!important` or extra selectors. Put an
application's own element resets (`a`, `button`, `*`) in a layer declared before `nubit`
(`@layer app-base, nubit;`), or they win over the components too.

## Development

```bash
pnpm install
pnpm build            # build all packages (tsdown + CSS + themes)
pnpm test             # vitest
pnpm typecheck
pnpm lint
pnpm validate:packages # publint + arethetypeswrong on packed tarballs
pnpm example:dev      # run the demo app (build packages first)
```

## Releasing

Versions are lockstep across all packages and semantic; release notes are GitHub Releases (no changelog files). Nobody tags or bumps `package.json` by hand: when CI passes on `main`, the Conventional Commits since the last tag decide the version (`feat` → minor, `fix`/`perf`/`revert` → patch, `!` or `BREAKING CHANGE:` → major; docs, chore, ci, test, refactor alone release nothing), CI creates the tag `vX.Y.Z` and runs the [release workflow](.github/workflows/release.yml) on it. That workflow sets every package to the tag's version, validates, publishes to npm with provenance (trusted publishing), and creates the GitHub Release with auto-generated notes. To force a version (or a release candidate such as `v3.0.0-rc.1`): Actions → CI → Run workflow on `main` with `version`.

## Security

Report vulnerabilities privately through the repository's **Security** tab; see
[`SECURITY.md`](SECURITY.md) for scope, supported versions, and what to expect.

## License

MIT
