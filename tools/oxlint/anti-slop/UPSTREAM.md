# Vendored anti-slop

Source: [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop), commit `63dbb09f73438e550a6991dc6d778f979ffbf183` (20 November 2026).

Copied on 18 December 2026 from dataduck's vendored copy (`tools/oxlint/anti-slop`, installed there on 10 December 2026 with the upstream skill's `skills/install-anti-slop/scripts/install.mjs`), which had not changed since the install. Nothing was changed after the copy except this file.

Installed plugin paths:

- `tools/oxlint/anti-slop/index.ts`: the generic plugin, `anti-slop`.
- `tools/oxlint/anti-slop/effect/index.ts`: the opt-in Effect plugin, `anti-slop-effect`.
- `tools/oxlint/anti-slop/vendor/eslint-stylistic/`: the engine of `require-readable-spacing`, with its own `LICENSE` and `UPSTREAM.md`.

`@oxlint/plugins` is a development dependency pinned to the exact version of `oxlint` (1.97.0): the two move together.

## Deviations from the upstream procedure

As in dataduck, except where noted:

- The plugins are not merged into `.oxlintrc.json`. They are registered in `.oxlintrc.anti-slop.json`, read only by `pnpm lint:anti-slop`, so `pnpm lint` and `pnpm verify` are unchanged. The rules are on at `error` there, except `require-readable-spacing` (off: blank lines are left to the author), eight rules that are off in tests, and four rules on `unknown` that are off in `src/core`, which works on the undecoded draft (the reason is in the config).
- `.oxlintrc.json` ignores this folder, so the files stay as upstream wrote them.

## Updating

Upstream's `skills/install-anti-slop/references/update.md` describes the update: stage the incoming source apart, merge three ways against the commit above, keep local changes. Update this record with the new commit.
