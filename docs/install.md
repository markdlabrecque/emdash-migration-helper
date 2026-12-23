# Install

Items marked **(verified)** were run during documentation on 2026-12-06 in a scratch project with Node 26.14.0, npm 11.21.3 and the cached `emdash-1.4.0.tgz` (integrity `sha512-dp56A8E5KCVSFVY6NSWbzgmgsUNWp7U1RX3f4qQKsY8WdB211pI3adAkLoG4R07KZ7zihxYz24DH9z5k4gLmhQ==`). WordPress-side requirements marked **(verified)** were confirmed in repeated real WordPress → EmDash migrations run by the maintainer.

## Prerequisites

### EmDash project (destination)

| Requirement | Exact version | Source of truth |
|---|---|---|
| Node.js | `>=24` (helper `engines`; EmDash 1.4.0 itself needs `>=22.16`) | `package.json` `engines` |
| `emdash` | `1.4.0` | `peerDependencies`, `scripts/local-wordpress/supported-sdk.json` `version`, CLI check `HELPER_EMDASH_VERSION_MISMATCH` |
| `typescript` | `6.0.3` | `peerDependencies`, `supported-sdk.json` `typescript`, CLI check `HELPER_TYPESCRIPT_VERSION_MISMATCH` |
| `zod` | `4.6.7` | `peerDependencies`; imported at runtime by `lib/*.mjs` |
| `kysely` | `0.29.8` | `peerDependencies`; imported by integration tests and for EmDash `Database` types |

EmDash itself brings its own dependencies (Astro, React, etc. — 58 runtime dependencies in 1.4.0). Modules that import EmDash at runtime (`image-values`, `media-integrity`) need that full tree installed, as in any normal EmDash project.

Layout requirement: `<project>/node_modules/emdash` must be a **real directory**, not a symlink. A symlinked or shared package store (for example pnpm's default layout) is refused with `REAL_LOCAL_SDK_DIRECTORY_REQUIRED` **(verified)**.

### WordPress source requirements

| Requirement | Notes |
|---|---|
| WordPress | Whatever version the EmDash Exporter plugin supports. The probe reports `wordpress_version`. **(verified in real migrations; no specific WordPress version is pinned by this package.)** |
| **EmDash Exporter** plugin | The official plugin that EmDash 1.4.0's "WordPress (EmDash Exporter)" source talks to. It exposes `/wp-json/emdash/v1/{probe,analyze,taxonomies,content,media,…}`. EmDash 1.4.0 source comments say menus need exporter ≥ 1.1.0 and taxonomy labels/post-type lists and comments need ≥ 1.2.0, so use **1.2.0 or later**. **(verified in real migrations.)** |
| Authentication | A WordPress **Application Password** for a user who can read all content. EmDash sends `Authorization: Basic base64(username:password)`. EmDash's `createBasicAuthToken(username, password)` builds it and strips the spaces WordPress shows in application passwords. The probe reports `capabilities.application_passwords`. Supply the token at runtime. Never store it in this package's configuration. |
| ACF Pro | Needed only if the source uses ACF fields such as **repeaters** (a Pro feature). The probe reports `capabilities.acf`. ACF data arrives in the item's `_acf` meta. |

### Optional local tooling

- **DDEV** to run a copy of the source WordPress locally (seen working with DDEV v1.25.6; this package does not drive DDEV). DDEV hostnames such as `http://wordpress-source.ddev.site` are accepted by the development transport.
- The development transport accepts only `http://` origins whose hostname is `localhost` or ends in `.test`, `.invalid`, `.localhost` or `.ddev.site`, with a pinned private IPv4 peer (`127.x`, `10.x`, `172.16–31.x`, `192.168.x`). See [migration-walkthrough.md](migration-walkthrough.md#2-configure-the-opt-in-development-transport).

## 1. Build the archive

From this package directory **(verified)**:

```sh
npm pack                                   # writes emdash-migration-helper-0.1.0.tgz
npm pack --pack-destination /some/dir      # or write it elsewhere
```

There are no `prepare`/`prepack`/`postinstall` scripts. `lib/` and `test-built/` are committed build outputs. Rebuild them with `npm run build` only after changing `scripts/local-wordpress/*.mts`.

## 2. Install into an EmDash project

```sh
cd /absolute/path/to/emdash-project
npm install --ignore-scripts --save-dev /absolute/path/emdash-migration-helper-0.1.0.tgz
```

**(verified)** The SDK, TypeScript and zod directories were byte-identical before and after. npm added `kysely@0.29.8` as a peer and recorded `"emdash-migration-helper": "file:…tgz"` in `devDependencies`. It also creates a bin shim, so `npx --no-install emdash-migration-helper …` and `node node_modules/emdash-migration-helper/bin/emdash-migration-helper.mjs …` are equivalent.

Always pass `--ignore-scripts`. The helper needs no install scripts, and this keeps installing it from ever running code.

## 3. `check`, `apply`, `check`

```sh
H=node_modules/emdash-migration-helper/bin/emdash-migration-helper.mjs
node $H check --project "$PWD"
node $H apply --project "$PWD"
node $H check --project "$PWD"
```

Output is one JSON line on stdout. Errors are one uppercase code on stderr with exit code 1. Results from the verification run:

| Step | Output |
|---|---|
| `check` on a fresh SDK | `{"version":"1.4.0","state":"supported-pristine","developmentConfigured":false,"writes":0}` |
| `apply` | `{"version":"1.4.0","state":"applied","developmentConfigured":false,"writes":17}` |
| `check` | `{"version":"1.4.0","state":"applied","developmentConfigured":false,"writes":0}` |
| `apply` again | `…"state":"applied",…"writes":0}` (idempotent) |

### States

| State | Meaning | What to do |
|---|---|---|
| `supported-pristine` | Every pinned file matches untouched EmDash 1.4.0, and no generated helper module collides | `apply` |
| `applied` | Every file matches the expected profile (default, or development if `--development-config` was given) | Nothing. `apply` writes 0 |
| `supported-storage-predecessor` | The SDK has the earlier full profile, which differs only in the repository JSON codec (repeater `false` was stored as `0`) | `apply` upgrades it, rewriting exactly 2 files (`src/database/repositories/content.ts`, `dist/content-BKHUVsE5.mjs`). Pass the same `--development-config` as before, if any. Existing stored data is **not** changed. |

### Errors (all write nothing)

| Code | Cause |
|---|---|
| `EXPLICIT_USAGE_REQUIRED` | Missing/unknown command or option, or a repeated option (verified) |
| `REAL_LOCAL_SDK_DIRECTORY_REQUIRED` | `node_modules/emdash` is a symlink or not a directory (verified) |
| `HELPER_EMDASH_VERSION_MISMATCH` | EmDash is not 1.4.0 (verified) |
| `HELPER_TYPESCRIPT_VERSION_MISMATCH` | The resolved `typescript` is not 6.0.3 |
| `HELPER_INCOMPATIBLE_BASELINE_NO_WRITES` | The files match none of the profiles: modified/drifted SDK (verified), wrong profile (for example `check` without the `--development-config` used at apply, verified), or partial application |
| `HELPER_GENERATED_MODULE_COLLISION_NO_WRITES` | A file the patch would create already exists with different bytes |
| `LOCAL_WORDPRESS_EXPLICIT_DEVELOPMENT_CONFIG_REQUIRED` | The development config is not a local HTTP origin with a private IPv4 peer (verified) |
| `HELPER_STAGED_*`, `HELPER_PREDECESSOR_REVERSAL_FAILED_NO_TARGET_WRITES`, `HELPER_TARGET_CHANGED_NO_WRITES` | Staging in a temp directory failed, or the SDK changed during apply |

`apply` stages and verifies the whole profile in a temporary directory before touching the project. Writing the files is still not transactional across files. If an `apply` is interrupted, reinstall the SDK (below) and apply again.

### Development profile

To enable the local-development transport, pass the same reviewed config to every `apply` and `check` **(verified)**:

```sh
node $H apply --project "$PWD" --development-config /absolute/path/development.json   # writes: 23
node $H check --project "$PWD" --development-config /absolute/path/development.json   # applied, developmentConfigured: true
```

Running `check` without the config on a development-profile SDK fails with `HELPER_INCOMPATIBLE_BASELINE_NO_WRITES`. That is expected: the profiles are mutually exclusive. To switch profiles, reinstall the SDK and apply again.

## Re-running after `npm install`

Reinstalling or updating `emdash` overwrites the patched files. Run `check` after every dependency install. If it reports `supported-pristine`, run `apply` again. Nothing reapplies automatically.

## Returning the SDK to pristine

Reinstall the exact SDK, then check:

```sh
rm -rf node_modules/emdash
npm install --ignore-scripts          # restores emdash@1.4.0 from your lockfile
node $H check --project "$PWD"        # supported-pristine
```

**(Partly verified.)** The verification run replaced `node_modules/emdash` by re-extracting the cached `emdash-1.4.0.tgz`, and `check` then reported `supported-pristine`. The `npm install` reinstall step itself was not run (no network registry access). Do not "unpatch" by editing files or pins. The per-patch `--revert` controllers exist for maintenance only (see [api.md](api.md#individual-patch-controllers)).

## Uninstall

```sh
npm uninstall --ignore-scripts emdash-migration-helper
rm -rf node_modules/emdash && npm install --ignore-scripts   # remove the patches too
```

Uninstalling the helper does **not** revert the patched SDK files, so reinstall EmDash as well. **(verified)** `npm uninstall` removed the helper. In the scratch project it also pruned an `emdash` directory that was not declared in `package.json`. In a real project `emdash` is a declared dependency and stays.
