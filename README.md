# emdash-migration-helper

Version-guarded patches and small helper modules for the **native WordPress import in EmDash 1.4.0**. They make EmDash's own importer safer and more faithful for a WordPress → EmDash CMS migration: correct JSON/repeater storage, ACF image-repeater binding, author exclusion, native image values, taxonomy and timestamp preflights, media integrity checks, and an opt-in local-development transport.

> **Status:** private, local package (`0.1.0`, `UNLICENSED`). It is not published to any registry. Install it from a locally built archive.

## What it is

- A CLI (`emdash-migration-helper check|apply`) that patches a **real local `node_modules/emdash` 1.4.0** directory. Every file it touches is checked against exact SHA-256 pins before and after writing.
- Seven importable helper modules (`emdash-migration-helper/<name>`) that you call from your own migration scripts around EmDash's native importer.

## What it is not

- Not a general WordPress importer. EmDash's native importer does the actual import, using the official EmDash Exporter WordPress plugin as its source.
- Not an EmDash upgrade tool. Only EmDash **1.4.0** is supported, and any other version is refused.
- Not a data-repair or migration-runner tool. It never opens a database, never contacts a WordPress site by itself, and has no install hooks.
- Not a security bypass. Native SSRF/TLS/auth protections stay on unless the narrowly scoped development transport is explicitly enabled (see [docs/security-and-limitations.md](docs/security-and-limitations.md)).

## Quick start

```sh
# 1. In this package directory: build the archive
npm pack                      # -> emdash-migration-helper-0.1.0.tgz

# 2. In your EmDash 1.4.0 project
npm install --ignore-scripts --save-dev /absolute/path/emdash-migration-helper-0.1.0.tgz
npx --no-install emdash-migration-helper check --project "$PWD"   # supported-pristine
npx --no-install emdash-migration-helper apply --project "$PWD"   # applied, writes: 17
npx --no-install emdash-migration-helper check --project "$PWD"   # applied, writes: 0
```

## Documentation

| Topic | File |
|---|---|
| Prerequisites, dependency versions, install/check/apply, reinstall and uninstall | [docs/install.md](docs/install.md) |
| End-to-end WordPress → EmDash migration walkthrough | [docs/migration-walkthrough.md](docs/migration-walkthrough.md) |
| CLI and module API reference with examples | [docs/api.md](docs/api.md) |
| Gotchas from real migrations | [docs/gotchas.md](docs/gotchas.md) |
| Running tests, build and type checks; known failures | [docs/development.md](docs/development.md) |
| Limitations and security rules | [docs/security-and-limitations.md](docs/security-and-limitations.md) |

`scripts/local-wordpress/MIGRATION-HELPER.md` is the older, detailed design note for the individual patches. The `docs/` files above are the user guide.

## Dependency summary

| Dependency | Version | Role |
|---|---|---|
| Node.js | `>=24` (verified with 26.14.0, npm 11.21.3) | runtime |
| `emdash` | **exactly 1.4.0** (peer) | the SDK being patched and called |
| `typescript` | **exactly 6.0.3** (peer) | the CLI transpiles generated modules and checks byte-for-byte reproducibility |
| `zod` | 4.6.7 (peer) | runtime validation in helper modules |
| `kysely` | 0.29.8 (peer) | EmDash's database layer, used by tests and integration code |
| `@types/node` 26.6.6, `@types/react` 19.3.0 | dev only | `npm run check:types` |

WordPress side: the official **EmDash Exporter** plugin, an Application Password for authentication, and **ACF Pro** if you migrate ACF repeater fields. See [docs/install.md](docs/install.md#wordpress-source-requirements).
