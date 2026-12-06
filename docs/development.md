# Testing and development

## Layout

- `scripts/local-wordpress/*.mts`: TypeScript sources for the helper modules and their tests.
- `lib/`: built `.mjs` + `.d.mts` (committed; these are what `exports` point at).
- `test-built/`: built tests. `test/`: plain-JS CLI and declaration tests.
- `scripts/apply-*.mjs` + `scripts/local-wordpress/*-pins.json`, `supported-sdk.json`: patch controllers and exact byte pins.
- `bin/emdash-migration-helper.mjs`: the CLI.

## Commands

```sh
npm run build          # transpile .mts -> lib/ and test-built/ with TypeScript 6.0.3
EMDASH_TEST_PRISTINE_SDK=/absolute/path/to/pristine/node_modules/emdash npm test
npm run check:types    # tsc --strict over scripts/local-wordpress/*.mts
```

Requirements: `node_modules` must contain `emdash@1.4.0` (with its dependencies), `typescript@6.0.3`, `zod@4.6.7`, `kysely@0.29.8`, `@types/node@26.6.6` and `@types/react@19.3.0`. Tests use only synthetic in-memory SQLite and disposable SDK file copies: no network, credentials or real content.

The importer integration tests import `emdash` from this package's own `node_modules`. **That SDK must have the current `applied` profile.** Prepare it with the CLI: put a pristine copy at `<dir>/node_modules/emdash`, then run `node bin/emdash-migration-helper.mjs apply --project <dir>`. `EMDASH_TEST_PRISTINE_SDK` must point at a separate **untouched** 1.4.0 copy. The CLI test copies its pinned files from it.

## Verified results (2026-12-06)

| Command | Result |
|---|---|
| `npm run build` | `GENERIC_HELPERS_AND_SYNTHETIC_TESTS_BUILT`; `lib/` and `test-built/` byte-identical to the committed files |
| `npm test` with a pristine `EMDASH_TEST_PRISTINE_SDK` and an `applied` package SDK | **24/24 pass** |
| `npm run check:types` | **83 errors, 0 in this package's code** (52 in `unstorage` driver typings, 31 in `astro`) |

## Known failures and why

1. **`clean SDK application is guarded…` (CLI test) fails when `EMDASH_TEST_PRISTINE_SDK` is unset.** The test asserts the variable is provided rather than guessing a location. Set it.
2. **`native validated repeater create/update preserves false versus zero…` fails when the package's own `node_modules/emdash` is in the `supported-storage-predecessor` profile** (or pristine). That profile stores repeater `false` as `0`, which is exactly what this regression test guards against. Run the CLI `apply` against that SDK to upgrade it. Then all tests pass.

   Either way, these 2 are environment failures, not code failures.
3. **`check:types` reports 83 errors**, all in upstream declaration files that EmDash 1.4.0 pulls in (`astro` config schema types and optional `unstorage` drivers whose peer types aren't installed) under `--strict`. None come from this package. They are left visible on purpose: no `skipLibCheck`, casts, suppressions or exclusions. Treat the type gate as "0 owned errors", not as green.

## Packaging

```sh
npm pack --dry-run     # review the file list before building an archive
```

The archive must contain `bin/`, `scripts/`, `lib/`, `test/`, `test-built/`, `docs/` and `README.md`, and nothing project-specific (no configs, databases, receipts, media or credentials).

## Rules for changes

- The pins in `supported-sdk.json` and `*-pins.json` are exact SHA-256 hashes of SDK files after each patch. Changing a patch changes its output bytes, so update the pins only together with the patch and a passing CLI test. Never edit pins to make an unfamiliar SDK pass.
- Generated module bytes depend on TypeScript 6.0.3. Other versions are refused.
