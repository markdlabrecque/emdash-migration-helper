# Limitations and security

## Pinned versions only

- Supports **EmDash 1.4.0** with **TypeScript 6.0.3** only. Every patched file is checked against an exact SHA-256 pin, and anything unfamiliar is refused without writing. There is no support for other EmDash versions. Upgrading EmDash means a new release of this helper.
- Only the covered SDK files are checked; this is not an attestation of the whole package.
- Applying the patch is a multi-file write, not a transaction. After an interruption, reinstall EmDash and apply again.

## The local transport is never for production or public origins

- The development transport is off unless **all** of these hold: the SDK was applied with `--development-config`, `NODE_ENV=development`, and `EMDASH_DEV_WORDPRESS_ORIGIN` equals the configured origin exactly.
- It accepts only `http://` local-development hostnames (`localhost`, `*.test`, `*.invalid`, `*.localhost`, `*.ddev.site`) connecting to one pinned private IPv4 address. It is not a general private-IP exception and not a TLS bypass.
- Never apply a development profile to an SDK that will be deployed. Never set those environment variables on a production or shared host. Before deploying, reinstall EmDash and apply the default profile (or none).
- Do not point it at a copy of a site you are not authorized to copy, and treat local copies of production data as sensitive.

## No credentials in configuration

- The development config holds origin, address, post type and media routes only. Unknown keys such as tokens are rejected.
- WordPress Application Passwords and `EMDASH_DEV_WORDPRESS_MEDIA_AUTH` are supplied at runtime (environment or prompt), never committed, never written into this package or its archive.
- Revoke the Application Password after migration.

## What the helper does not do

- It does not open databases, migrate or repair stored data, fetch from WordPress on its own, create taxonomy definitions or terms, broaden taxonomy policy, or create Media.
- It does not cover legacy WXR/XML import, front-end rendering, image renditions, editorial workflow, deployment or publishing.
- Passing tests prove behaviour on synthetic data only. Each real migration still needs its own verification (see [migration-walkthrough.md](migration-walkthrough.md#7-verify)).
